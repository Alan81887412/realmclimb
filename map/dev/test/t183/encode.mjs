// 只把完全相同的量化資料換成 EXT_meshopt_compression。禁止重排三角形與重新量化。
import { createRequire } from 'node:module'
import { readFileSync, writeFileSync, mkdirSync, readdirSync } from 'node:fs'
import { resolve, join } from 'node:path'
import { createHash } from 'node:crypto'
import { gzipSync } from 'node:zlib'
import assert from 'node:assert/strict'
import decoder from '../../../cc/meshopt_decoder.js'
const { MeshoptEncoder: encoder } = createRequire(import.meta.url)('meshoptimizer')
await Promise.all([encoder.ready, decoder.ready])
const [, , src, dest] = process.argv
assert(src && dest && resolve(src) !== resolve(dest))
const ext = 'EXT_meshopt_compression'
console.log('模型,原始,單純gzip,meshopt,原始SHA256')
for (const folder of ['hq', 'hqx']) {
  const input = join(src, folder),
    output = join(dest, folder)
  mkdirSync(output, { recursive: true })
  for (const file of readdirSync(input)
    .filter((f) => f.endsWith('.bin'))
    .sort()) {
    const root = file.slice(0, -4),
      json = root + '.json',
      doc = JSON.parse(readFileSync(join(input, json)))
    const raw = readFileSync(join(input, file))
    assert.equal(doc.buffers.length, 1)
    assert.equal(doc.buffers[0].byteLength, raw.length)
    const chunks = []
    let offset = 0
    const verify = Buffer.alloc(raw.length)
    for (const [i, v] of doc.bufferViews.entries()) {
      const index = v.target === 34963,
        a = doc.accessors.find((a) => a.bufferView === i)
      const stride = index ? (a.componentType === 5125 ? 4 : 2) : v.byteStride
      const count = v.byteLength / stride
      assert(Number.isInteger(count) && count >= a.count && (count - a.count) * stride < 4)
      const source = new Uint8Array(raw.buffer, raw.byteOffset + v.byteOffset, v.byteLength)
      // TRIANGLES 可能旋轉三角形起點，INDICES 保留逐一相同的索引順序。
      const mode = index ? 'INDICES' : 'ATTRIBUTES'
      const data = encoder.encodeGltfBuffer(source, count, stride, mode)
      decoder.decodeGltfBuffer(
        verify.subarray(v.byteOffset, v.byteOffset + v.byteLength),
        count,
        stride,
        data,
        mode,
      )
      v.buffer = 1
      v.extensions = {
        [ext]: {
          buffer: 0,
          byteOffset: offset,
          byteLength: data.byteLength,
          byteStride: stride,
          count,
          mode,
        },
      }
      const pad = -data.length & 3
      chunks.push(data, Buffer.alloc(pad))
      offset += data.length + pad
    }
    assert(verify.equals(raw), file)
    const buf = Buffer.concat(chunks)
    assert(buf.length < raw.length)
    for (const k of ['extensionsUsed', 'extensionsRequired']) (doc[k] ??= []).push(ext)
    doc.buffers[0].byteLength = buf.length
    doc.buffers.push({ byteLength: raw.length, extensions: { [ext]: { fallback: true } } })
    writeFileSync(join(output, file), buf, { flag: 'wx' })
    writeFileSync(join(output, json), JSON.stringify(doc), { flag: 'wx' })
    console.log(
      [
        folder + '/' + file,
        raw.length,
        gzipSync(raw).length,
        buf.length,
        createHash('sha256').update(raw).digest('hex'),
      ].join(','),
    )
  }
}
