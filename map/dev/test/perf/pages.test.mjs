import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createContext, runInContext } from 'node:vm'

// 不開伺服器，使用庫中實際編譯的 Basis JS 和 WASM。模擬 Pages 給通用類型時也要能解碼。
for (const type of ['application/wasm', 'application/octet-stream']) {
  test('轉碼 Worker 的版本網址與 KTX2 解碼 ' + type, async () => {
    const base = new URL('../../render/basis/', import.meta.url)
    const read = (path) => readFileSync(new URL(path, base))
    const requests = []
    let result
    const context = createContext({
      self: { location: { href: new URL('worker.js', base).href } },
      console: { log() {}, warn() {}, error() {} },
      performance,
      TextDecoder,
      TextEncoder,
      Response,
      setTimeout,
      clearTimeout,
      importScripts(path) {
        requests.push(path)
        runInContext(read(path).toString(), context)
      },
      async fetch(path) {
        requests.push(path)
        return new Response(read(path), { headers: { 'Content-Type': type } })
      },
      postMessage(value) {
        result = value
      },
    })
    runInContext(read('worker.js').toString(), context)
    const name = Object.values(JSON.parse(read('../../../m/ktx/index.json')))[0]
    const buffer = read('../../../m/ktx/' + name + '.ktx2')
    await context.onmessage({ data: { id: 1, buffer, target: 2 } })
    assert.equal(result.error, undefined)
    assert.ok(result.width > 0 && result.height > 0 && result.mips.length > 1)
    assert.match(requests[0], /basis_transcoder\.js\?v=[\da-f]{10}$/)
    assert.match(requests[1], /basis_transcoder\.wasm\?v=[\da-f]{10}$/)
  })
}
