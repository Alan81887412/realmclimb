import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { unpack } from '../t183/unpack.mjs'
import { decodeView, installWorkers } from '../../render/mesh_workers.mjs'
import decoder from '../../../cc/meshopt_decoder.js'
import { decodeNear } from '../../render/hqx.mjs'

const read = (name) => readFileSync(new URL('../../../' + name, import.meta.url))

test('36 個近景層級解壓後與原二進位逐位元相同，含頂點順序和索引', () => {
  const cases = read('dev/docs/t183/geometry.csv').toString().trim().split('\n').slice(1)
  assert.equal(cases.length, 36)
  for (const row of cases) {
    const [path, original, , packed, hash] = row.split(',')
    const doc = JSON.parse(read('m/' + path.replace('.bin', '.json')))
    const data = read('m/' + path)
    assert.equal(data.length, +packed, path)
    assert.equal(doc.buffers[0].byteLength, data.length, path)
    assert(doc.extensionsRequired.includes('EXT_meshopt_compression'))
    const raw = unpack(doc, data)
    assert.equal(raw.length, +original)
    assert.equal(createHash('sha256').update(raw).digest('hex'), hash, path)
  }
})

test('近景共用 Worker 失敗時用同一份原始資料同步解碼', async (t) => {
  const doc = JSON.parse(read('m/hqx/SBc_u.json'))
  const buf = new Uint8Array(read('m/hqx/SBc_u.bin')).buffer
  const ext = doc.bufferViews[0].extensions.EXT_meshopt_compression
  const reference = await decodeView(decoder, buf, ext)
  let attempts = 0
  const fake = {
    ...decoder,
    useWorkers() {},
    async decodeGltfBufferAsync() {
      attempts++
      throw Error('模擬失敗')
    },
  }
  const old = globalThis.Worker
  t.after(() => {
    if (old === undefined) delete globalThis.Worker
    else globalThis.Worker = old
  })
  globalThis.Worker = class {}
  installWorkers({ register() {} }, fake)
  assert.deepEqual(await decodeView(fake, buf, ext), reference)
  assert.deepEqual(await decodeView(fake, buf, ext), reference)
  assert.equal(attempts, 1)
})

test('損壞的近景描述不能送往解碼器', async (t) => {
  const doc = JSON.parse(read('m/hqx/SBc_u.json'))
  const buf = new Uint8Array(read('m/hqx/SBc_u.bin')).buffer
  const old = globalThis.MeshoptDecoder
  t.after(() => {
    if (old === undefined) delete globalThis.MeshoptDecoder
    else globalThis.MeshoptDecoder = old
  })
  globalThis.MeshoptDecoder = decoder
  const ext = doc.bufferViews[0].extensions.EXT_meshopt_compression
  ext.byteLength = buf.byteLength + 1
  await assert.rejects(decodeNear({}, doc, buf), /壓縮區塊不符/)
})
