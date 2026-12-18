// 用遊戲隨附的解碼器還原量化資料，供幾何測試讀取。
import decoder from '../../../cc/meshopt_decoder.js'
await decoder.ready
export function unpack(doc, bytes) {
  const raw = Buffer.alloc(doc.buffers[1].byteLength)
  for (const view of doc.bufferViews) {
    const e = view.extensions.EXT_meshopt_compression
    decoder.decodeGltfBuffer(
      raw.subarray(view.byteOffset, view.byteOffset + view.byteLength),
      e.count,
      e.byteStride,
      bytes.subarray(e.byteOffset, e.byteOffset + e.byteLength),
      e.mode,
    )
  }
  return raw
}
