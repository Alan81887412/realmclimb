let pool
export async function decodeView(decoder, buffer, ext) {
  const { count, byteStride, mode, filter } = ext
  const src = new Uint8Array(buffer, ext.byteOffset || 0, ext.byteLength)
  if (pool === decoder && count * byteStride >= 65536) {
    let timer
    try {
      const data = await Promise.race([
        decoder.decodeGltfBufferAsync(count, byteStride, src, mode, filter),
        new Promise((_, reject) => {
          timer = setTimeout(() => reject(Error('解碼逾時')), 5000)
        }),
      ])
      return data.buffer
    } catch (err) {
      if (pool) console.warn('改用同步解碼', err)
      pool = undefined
    } finally {
      clearTimeout(timer)
    }
  }
  const data = new Uint8Array(count * byteStride)
  decoder.decodeGltfBuffer(data, count, byteStride, src, mode, filter)
  return data.buffer
}

// r128 內建的 EXT_meshopt_compression 只叫同步版。以同名插件接回原解碼器，
// 大區塊傳給隨附的 Worker 池，原始 buffer 仍可供同檔的其他 view 或失敗重試。
export function installWorkers(loader, decoder) {
  if (!decoder?.supported || !decoder.useWorkers || !decoder.decodeGltfBufferAsync || !globalThis.Worker)
    return
  decoder.useWorkers(2)
  pool = decoder
  const name = 'EXT_meshopt_compression'
  loader.register((parser) => ({
    name,
    loadBufferView(index) {
      const ext = parser.json.bufferViews[index].extensions?.[name]
      if (!ext) return null
      return Promise.all([parser.getDependency('buffer', ext.buffer), decoder.ready]).then(([buffer]) =>
        decodeView(decoder, buffer, ext),
      )
    },
  }))
}
