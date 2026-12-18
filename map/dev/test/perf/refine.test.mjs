import { unpack } from '../t183/unpack.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { refine, createRefiner } from '../../render/refine.mjs'

test('共邊只建一個中點，UV、繞序及原陣列不變', () => {
  const src = {
    position: Float32Array.of(0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 1, 0),
    normal: Float32Array.from({ length: 12 }, (_, i) => +(i % 3 === 2)),
    uv: Float32Array.of(0, 0, 1, 0, 0, 1, 1, 1),
    index: Uint16Array.of(0, 1, 2, 2, 1, 3),
  }
  const copy = structuredClone(src)
  for (const full of [false, true]) {
    const { position: p, uv, index } = refine({ ...src, full })
    assert.equal(index.length, full ? 24 : 12)
    assert.equal(p.length, full ? 27 : 15)
    assert.equal(uv.length, (p.length / 3) * 2)
    let sum = 0
    for (let i = 0; i < index.length; i += 3) {
      const a = index[i] * 2,
        b = index[i + 1] * 2,
        c = index[i + 2] * 2
      const area = (uv[b] - uv[a]) * (uv[c + 1] - uv[a + 1]) - (uv[b + 1] - uv[a + 1]) * (uv[c] - uv[a])
      assert.ok(area > 0)
      sum += area
    }
    assert.equal(sum, 2)
    assert.deepEqual(src, copy)
  }
})

test('平滑邊有曲率，重合的 UV 接縫保持直線', () => {
  const src = {
    position: Float32Array.of(0, 0, 0, 1, 0, 0, 0, 1, 0),
    normal: Float32Array.of(-0.25, 0, 0.968, 0.25, 0, 0.968, 0, 0, 1),
    uv: Float32Array.of(0, 0, 1, 0, 0, 1),
    index: Uint16Array.of(0, 1, 2),
    full: true,
  }
  const z = refine(src).position[11]
  assert.ok(z > 0 && z <= 0.04)
  src.position = Float32Array.of(...src.position, 0, 0, 0)
  src.normal = Float32Array.of(...src.normal, 0, 1, 0)
  src.uv = Float32Array.of(...src.uv, 0.9, 0.9)
  assert.equal(refine(src).position[14], 0)
})

test('細長薄片限制共邊的位移', () => {
  const g = refine({
    position: Float32Array.of(0, 0, 0, 1, 0, 0, 0, 0.001, 0),
    normal: Float32Array.of(-0.25, 0.968, 0, 0.25, 0.968, 0, 0, 1, 0),
    uv: Float32Array.of(0, 0, 1, 0, 0, 1),
    index: Uint16Array.of(0, 1, 2),
    full: true,
  })
  assert.ok(Math.abs(g.position[10]) < 0.0001)
})

// 直接讀取庫內的量化交錯網格，避免只驗到人工三角形。
function read(name) {
  const file = (ext) => readFileSync(new URL('../../../m/hq/' + name + '.' + ext, import.meta.url))
  const doc = JSON.parse(file('json')),
    bytes = unpack(doc,file('bin'))
  const prim = doc.meshes[0].primitives[0]
  function data(id) {
    const a = doc.accessors[id],
      v = doc.bufferViews[a.bufferView]
    const n = { SCALAR: 1, VEC2: 2, VEC3: 3 }[a.type]
    const [read, size, max] = {
      5122: ['readInt16LE', 2, 32767],
      5123: ['readUInt16LE', 2, 65535],
      5125: ['readUInt32LE', 4, 1],
    }[a.componentType]
    const out = n === 1 ? new Uint32Array(a.count) : new Float32Array(a.count * n)
    for (let i = 0; i < out.length; i++) {
      const offset =
        v.byteOffset + a.byteOffset + Math.floor(i / n) * (v.byteStride || n * size) + (i % n) * size
      out[i] = bytes[read](offset) / (a.normalized ? max : 1)
    }
    return out
  }
  const a = prim.attributes
  return {
    index: data(prim.indices),
    position: data(a.POSITION),
    normal: data(a.NORMAL),
    uv: data(a.TEXCOORD_0),
  }
}
for (const name of ['FRc', 'TAc', 'SBc', 'HTc', 'A08n', 'A09n', 'A21An', 'A21Bn', 'A21Cn']) {
  test(name + ' 兩級面數與索引範圍', () => {
    const src = read(name),
      counts = [src.index.length / 3]
    for (const full of [false, true]) {
      const g = refine({ ...src, full }),
        n = g.position.length / 3
      assert.equal(g.normal.length, 3 * n)
      assert.equal(g.uv.length, 2 * n)
      assert.ok(g.position.every(Number.isFinite))
      assert.ok(g.index.every((i) => i < n))
      counts.push(g.index.length / 3)
    }
    console.log(name, ...counts)
    assert.ok(counts[1] >= counts[0] * 1.5 && counts[1] <= counts[0] * 2)
    assert.equal(counts[2], counts[0] * 4)
  })
}

test('延遲完成只安裝最後選定的層級，千次換檔共用兩份結果', async () => {
  const messages = [],
    tasks = []
  class WorkerStub {
    postMessage(data) {
      messages.push(() => this.onmessage({ data: refine(data) }))
    }
    terminate() {}
  }
  class BufferGeometry {
    attributes = {}
    setAttribute(k, v) {
      this.attributes[k] = v
    }
    setIndex(i) {
      this.index = i
    }
    dispose() {
      this.released = true
    }
  }
  class BufferAttribute {
    constructor(array, itemSize) {
      Object.assign(this, { array, itemSize, count: array.length / itemSize })
    }
    getX(i) {
      return this.array[i * this.itemSize]
    }
    getY(i) {
      return this.array[i * this.itemSize + 1]
    }
    getZ(i) {
      return this.array[i * this.itemSize + 2]
    }
  }
  const src = new BufferGeometry()
  src.setIndex(new BufferAttribute(Uint16Array.of(0, 1, 2), 1))
  src.setAttribute('position', new BufferAttribute(Float32Array.of(0, 0, 0, 1, 0, 0, 0, 1, 0), 3))
  src.setAttribute('normal', new BufferAttribute(Float32Array.of(0, 0, 1, 0, 0, 1, 0, 0, 1), 3))
  src.setAttribute('uv', new BufferAttribute(Float32Array.of(0, 0, 1, 0, 0, 1), 2))
  const original = globalThis.Worker
  try {
    globalThis.Worker = WorkerStub
    const refiner = createRefiner(
      { BufferGeometry, BufferAttribute },
      (task) => {
        tasks.push(task)
        return task
      },
      () => {},
    )
    const a = { geometry: src },
      b = { geometry: src }
    refiner.select('extreme')
    refiner.attach(a)
    refiner.attach(b)
    refiner.select('ultra')
    refiner.select(null)
    await Promise.resolve()
    messages[0]()
    await tasks[0]
    assert.equal(a.geometry, src)
    refiner.select('extreme')
    const extreme = a.geometry
    assert.equal(extreme.index.count, 12)
    await Promise.resolve()
    messages[1]()
    await tasks[1]
    assert.equal(a.geometry, extreme)
    refiner.select('ultra')
    const ultra = a.geometry
    assert.equal(ultra.index.count, 6)
    const levels = [null, null, null, 'ultra', 'extreme']
    let seed = 172
    for (let i = 0; i < 1000; i++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
      const level = levels[seed % 5]
      refiner.select(level)
      assert.equal(a.geometry, level === 'ultra' ? ultra : level === 'extreme' ? extreme : src)
      assert.equal(a.geometry, b.geometry)
    }
    assert.equal(tasks.length, 2)
    assert.equal(messages.length, 2)
  } finally {
    if (original) globalThis.Worker = original
    else delete globalThis.Worker
  }
})

test('細分失敗按畫質及共用索引計數，手動重試不重複派工', async () => {
  const tasks = []
  const api = createRefiner({}, (p, retry) => {
    tasks.push({ p, retry })
    return p
  }, () => {})
  const old = globalThis.Worker
  globalThis.Worker = class {
    constructor() { throw Error('測試拒絕建立背景工作者') }
  }
  try {
    const geometry = { index: {} }
    api.select('extreme')
    api.attach({ geometry })
    api.attach({ geometry })
    await assert.rejects(tasks[0].p)
    assert.equal(api.failed, 1)
    api.select('extreme')
    assert.equal(tasks.length, 1)
    api.select('extreme', true)
    api.select('extreme', true)
    await assert.rejects(tasks[1].p)
    assert.equal(api.failed, 1)
    assert.deepEqual(tasks.map(t => t.retry), [false, true])
    api.select(null)
    assert.equal(api.failed, 0)
  } finally {
    if (old) globalThis.Worker = old
    else delete globalThis.Worker
  }
})
