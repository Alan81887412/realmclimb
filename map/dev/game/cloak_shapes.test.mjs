import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { cover, decode, shapes } from './cloak_shapes.mjs'

const read = (sex) => {
  const data = gunzipSync(readFileSync(new URL('../../m/wolf_' + sex + '.dat', import.meta.url)))
  return decode(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength))
}

test('披肩資料與男女底模一致，內收上限 18 mm 且大部分身體不動', () => {
  for (const sex of ['m', 'f']) {
    const t = read(sex)
    assert.equal(t.n, sex === 'm' ? 19500 : 19530)
    assert.equal(t.v, 3469)
    assert.ok(t.count > 5)
    let affected = 0
    for (let i = 0; i < t.inset.length; i += 3) {
      const v = Math.hypot(t.inset[i], t.inset[i + 1], t.inset[i + 2])
      if (v > 0) affected++
      assert.ok(v <= 18001)
    }
    assert.ok(affected > 0 && affected < t.n * 0.15)
    assert.equal(shapes(t, []), undefined)
  }
  assert.throws(() => decode(new ArrayBuffer(16)), /版本/)
})

test('身體遮蔽保留捏臉鉤子，卸下恢復原材質、陰影和頂點', () => {
  let disposed = 0
  class Material {
    dispose() {
      disposed++
    }
    clone() {
      return new Material()
    }
    customProgramCacheKey() {
      return 'skin'
    }
    onBeforeCompile(shader) {
      shader.skin = true
    }
  }
  const T = {
    MeshDepthMaterial: Material,
    BufferAttribute: class {
      constructor(array) {
        this.array = array
      }
    },
  }
  const original = new Material(),
    shadow = new Material(),
    position = new Float32Array([0, 1, 0])
  const sk = {
    material: original,
    customDepthMaterial: shadow,
    geometry: {
      attributes: { position },
      setAttribute(k, v) {
        this.attributes[k] = v
      },
    },
  }
  const t = { inset: new Int16Array([0, -16000, 0]) }
  const restore = cover(T, sk, t)
  for (const m of [sk.material, sk.customDepthMaterial]) {
    const s = { vertexShader: '#include <begin_vertex>' }
    m.onBeforeCompile(s)
    assert.match(s.vertexShader, /transformed \+= mantleInset/)
    assert.equal(!!s.skin, m === sk.material)
  }
  restore()
  assert.equal(disposed, 2)
  assert.equal(sk.material, original)
  assert.equal(sk.customDepthMaterial, shadow)
  assert.deepEqual(position, new Float32Array([0, 1, 0]))
  const other = new Material(),
    clear = cover(T, sk, t)
  sk.material = other
  clear()
  assert.equal(sk.material, other)
})
