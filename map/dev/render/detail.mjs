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
    list = [],
    fr = new T.Frustum(),
    vp = new T.Matrix4()
  let dirty = true,
    active = false
  // 串流換上近模前留下高畫質的原網格。重複民居共用同一批和原貼圖。
  const middle = new WeakMap()
  function remember(mesh) {
    const m=mesh.material
    if(middle.has(m))return
    const material=m.clone()
    material.onBeforeCompile=m.onBeforeCompile
    middle.set(m,{geometry:mesh.geometry,material,name:'中景民居'})
  }
  // 只把相鄰的靜態來源收進同一層，維持 r128 主畫面和陰影的走訪次序。
  // 不用 Group，避免重設物件的 groupOrder。低畫質直接顯示來源。
  const sources = []
  function addSource(root, lod) {
    let block = sources[sources.length - 1]
    if (!block || scene.children[scene.children.length - 1] !== block) {
      block = new T.Object3D()
      block.visible = !active
      sources.push(block)
      scene.add(block)
    }
    block.add(root)
    // 來源階層只會在換模時改變。父矩陣仍逐格計算，郵船升降時當格就能更新子樹。
    const update = lod.updateMatrixWorld, last = new T.Matrix4()
    let valid = false
    lod.updateMatrixWorld = function (force) {
      if (valid && !this.userData.refresh && last.equals(root.matrixWorld)) return
      update.call(this, true)
      last.copy(root.matrixWorld)
      valid = true
      this.userData.refresh = false
    }
  }
  // 同一份幾何的所有重複物件只建立一組緩衝。區分投影與不投影，避免陰影重畫整片城鎮。
  function batch(src) {
    let b = batches.get(src.material)
    if (b) {
      // 背景換模時來源材質身分不變，已建立的實例批次也要換回對應的貼圖和面向。
      b.m.map = src.material.map
      b.m.normalMap = src.material.normalMap
      if (b.m.side !== src.material.side) {
        b.m.side = src.material.side
        b.m.needsUpdate = true
      }
      b.src=src
      if(b.view)b.view.geometry=src.geometry
      if(b.shadow)b.shadow.geometry=src.geometry
      return b
    }
    const m = src.material.clone()
    m.onBeforeCompile = src.material.onBeforeCompile
    dissolve(m, false)
    b = { src, m, shadow: null, view: null, cap: 0 }
    batches.set(src.material, b)
    list.push(b)
    src.material.addEventListener('dispose', release)
    return b
  }
  function release() {
    const b = batches.get(this)
    for (const im of [b.shadow, b.view])
      if (im) {
        scene.remove(im)
        im.dispose()
      }
    b.m.dispose()
    this.removeEventListener('dispose', release)
    batches.delete(this)
    list.splice(list.indexOf(b), 1)
    dirty = true
  }
  function allocate(b, shadow) {
    const im = new T.InstancedMesh(b.src.geometry, shadow ? caster : b.m, b.cap)
    im.userData.uploaded = 0
    im.userData.matrixDirty = im.userData.cutDirty = false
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
    for (const item of items) {
      const lod = item.lod
      // 串流只重建實際換模的位置。已載好的 700 多個位置沿用原矩陣與包圍球。
      if (item.parts && !lod.userData.changed) continue
      lod.userData.changed = false
      if (item.parts) for (const layer of item.parts) for (const part of layer) part.b.cap--
      if(item.mid)for(const p of item.mid)p.b.cap--
      item.mid=null
      lod.parent.updateWorldMatrix(true, true)
      item.parts = lod.levels.map((l,index) => {
        const list = []
        l.object.traverse((o) => {
          if (!o.isMesh) return
          if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere()
          const alt=index===0&&middle.get(o.material)
          if(alt&&alt.geometry!==o.geometry){
            if(!alt.geometry.boundingSphere)alt.geometry.computeBoundingSphere()
            const mb=batch(alt)
            mb.cap++
            item.mid??=[]
            item.mid.push({b:mb,matrix:o.matrixWorld,
              ball:alt.geometry.boundingSphere.clone().applyMatrix4(o.matrixWorld)})
          }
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
      for (const key of ['shadow', 'view']) {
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
      const im = shadow ? b.shadow || (b.shadow = allocate(b, true)) : b.view || (b.view = allocate(b, false))
      const i = im.count++
      // 靜止鏡位仍可能有郵船升降、物件換序和淡入淡出。依實際 Float32 內容分開判斷。
      const state = im.userData, pos = i * 16, a = im.instanceMatrix.array, e = p.matrix.elements
      if (!state.matrixDirty && i < state.uploaded) {
        for (let k = 0; k < 16; k++) {
          if (a[pos+k] !== Math.fround(e[k])) { state.matrixDirty = true; break }
        }
      } else state.matrixDirty = true
      if (state.matrixDirty) im.setMatrixAt(i, p.matrix)
      if (i >= state.uploaded || im.instanceColor.getX(i) !== Math.fround(cut)) {
        state.cutDirty = true
        im.instanceColor.setX(i, cut)
      }
    }
  }
  function update(camera, quality, oldTown=false) {
    const range=quality==='extreme'?120:quality==='ultra'?75:54
    const enabled = quality !== 'low'
    if (enabled !== active) {
      active = enabled
      for (const block of sources) block.visible = !active
      for (const item of items) item.lod.visible = !active
      for (let i = 0; i < list.length; i++) {
        const b = list[i]
        if (b.shadow) b.shadow.visible = false
        if (b.view) b.view.visible = false
      }
    }
    if (!enabled) return

    if (dirty) rebuild()
    for (let i = 0; i < list.length; i++) {
      const b = list[i]
      if (b.shadow) b.shadow.count = 0
      if (b.view) b.view.count = 0
    }
    fr.setFromProjectionMatrix(vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse))
    for (let j = 0; j < items.length; j++) {
      const item = items[j],
        root = item.lod.parent
      if (!root.visible) continue
      const d = root.position.distanceTo(camera.position),
        levels = item.lod.levels,
        parts = item.parts
      if (d < range) submit(parts[1].length ? parts[1] : parts[0], 1, true)
      // 陰影仍用原本的遠模。第一圈只在極致使用，第二圈沿用既有切換帶。
      let first=parts[0]
      if(!oldTown&&quality==='extreme'&&item.mid&&item.mid.length===first.length&&d>32){
        if(d<40){
          const k=(d-32)/8
          submit(first,-k,false)
          submit(item.mid,k,false)
          continue
        }
        first=item.mid
      }
      let i = 0
      for (; i + 1 < levels.length; i++) {
        const edge = levels[i + 1].distance,
          w = Math.min(6, edge * 0.066)
        if (d >= edge + w) continue
        if (d > edge - w && parts[i].length && parts[i + 1].length) {
          const k = (d - edge + w) / (2 * w)
          if (k < 1) submit(i===0?first:parts[i], -k, false)
          if (k > 0) submit(parts[i + 1], k, false)
          i = -1
        } else if (d >= edge) i++
        break
      }
      if (i >= 0) submit(i===0?first:parts[i], 1, false)
    }
    for (let i = 0; i < list.length; i++) {
      const b = list[i]
      finish(b.shadow)
      finish(b.view)
    }
  }
  function finish(im) {
    if (!im) return
    im.visible = !!im.count
    if (im.visible) {
      const state = im.userData
      if (state.matrixDirty) {
        im.instanceMatrix.updateRange.count = im.count * 16
        im.instanceMatrix.needsUpdate = true
      }
      if (state.cutDirty) {
        im.instanceColor.updateRange.count = im.count * 3
        im.instanceColor.needsUpdate = true
      }
      state.uploaded = im.count
      state.matrixDirty = state.cutDirty = false
    }
  }
  return {
    update,
    addSource,
    remember,
    changed(lod) {
      if (!lod?.isLOD) return
      lod.userData.refresh = true
      lod.userData.changed = true
      dirty = true
    },
  }
}

// 原檔有正反面共用頂點的葉片，兩邊加總會抵消。只補零法線，取最大相鄰面的方向。
// s1Geo 已轉浮點，hqx 仍為正規化整數。r128 的 setXYZ 直接寫入底層陣列。
export function fillMissingNormals(T, g) {
  const p = g.attributes.position,
    n = g.attributes.normal,
    index = g.index
  let missing = 0
  for (let i = 0; i < n.count; i++) if (!n.getX(i) && !n.getY(i) && !n.getZ(i)) missing++
  if (!missing) return 0
  const packed = n.normalized && n.data?.array instanceof Int8Array
  const weights = new Float64Array(n.count)
  for (let i = 0; i < n.count; i++) if (n.getX(i) || n.getY(i) || n.getZ(i)) weights[i] = Infinity
  const a = new T.Vector3(),
    b = new T.Vector3(),
    c = new T.Vector3()
  for (let i = 0; i < (index ? index.count : p.count); i += 3) {
    const x = index ? index.getX(i) : i,
      y = index ? index.getX(i + 1) : i + 1,
      z = index ? index.getX(i + 2) : i + 2
    if (weights[x] === Infinity && weights[y] === Infinity && weights[z] === Infinity) continue
    a.fromBufferAttribute(p, x)
    b.fromBufferAttribute(p, y).sub(a)
    c.fromBufferAttribute(p, z).sub(a)
    b.cross(c)
    const w = b.lengthSq()
    if (!w) continue
    b.multiplyScalar(1 / Math.sqrt(w))
    for (let j = 0; j < 3; j++) {
      const v = j === 0 ? x : j === 1 ? y : z
      if (w > weights[v]) {
        weights[v] = w
        if (packed) n.setXYZ(v, Math.round(b.x * 127), Math.round(b.y * 127), Math.round(b.z * 127))
        else n.setXYZ(v, b.x, b.y, b.z)
      }
    }
  }
  for (let i = 0; i < n.count; i++) if (!weights[i]) n.setXYZ(i, 0, packed ? 127 : 1, 0)
  n.needsUpdate = true
  return missing
}
