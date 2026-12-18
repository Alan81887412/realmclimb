import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { roofIndex, atlas } from '../../render/shelter.mjs'
import { levels } from '../../render/weather_fx.mjs'

const html = readFileSync(new URL('../../../index.html', import.meta.url), 'utf8')
const at = Function(
  html.slice(html.indexOf('function mcolAt'), html.indexOf('function mcolBlocks')) + ';return mcolAt',
)()
const bridge = { x: 35, y: 20, hl: 6, hw: 2.2, pad: 0.2, c: 0, s: 1, ta: 3, tb: 9 }
const g = { nx: 2, nz: 1, K: 2, d: new Uint8Array([0, 10, 195, 255, 0, 0, 0, 0]) }
const house = {
  mesh: 1,
  x: 30,
  y: 20,
  r: 4,
  X: 30,
  Y: 20,
  cr: 0,
  sr: 1,
  base: 1,
  sy: 4,
  ky: 1,
  k: 1,
  sx: 4,
  sz: 4,
  g,
}
const roofs = roofIndex(
  new Map([
    [0, [house]],
    [1, [house]],
  ]),
  [bridge],
  at,
)

test('旋轉過的兩層建築取最高實面，空格不擋雨', () => {
  assert.equal(roofs.shelter(30, 19, 2), 1)
  assert.equal(roofs.shelter(30, 19, 5), 0)
  assert.equal(roofs.shelter(30, 21, 2), 0)
  assert.equal(roofs.top(30, 19), 5)
  assert.equal(roofs.cells.get(3 * 4096 + 2).filter((x) => x === house).length, 1)
})
test('橋下遮雨，橋面受雨，走路外擴不算屋頂', () => {
  assert.equal(roofs.top(35, 17), 4.5)
  assert.equal(roofs.top(35, 23), 7.5)
  assert.equal(roofs.shelter(35, 20, 2), 1)
  assert.equal(roofs.shelter(35, 20, 6), 0)
  assert.equal(roofs.top(37.1, 20), -128)
  assert.ok(roofs.shelter(37, 20, 2) < 1)
})
test('真實 A14 鐵匠鋪碰撞資料包含懸空屋簷', () => {
  const grid = JSON.parse(readFileSync(new URL('../../../m/cols.json', import.meta.url))).A14
  grid.d = Buffer.from(grid.d, 'base64')
  const roof = roofIndex(new Map([[0, [{ ...house, g: grid }]]]), [], at)
  let hits = 0
  for (let i = 0; i < grid.d.length; i += grid.K * 2) {
    if (grid.d[i] < 95 || grid.d[i + 1] <= grid.d[i]) continue
    const j = i / (grid.K * 2)
    const y = 20 + 4 * (((j % grid.nx) + 0.5) / grid.nx - 0.5),
      x = 30 + 4 * ((Math.floor(j / grid.nx) + 0.5) / grid.nz - 0.5)
    assert.ok(roof.top(x, y) >= 1 + (4 * grid.d[i + 1]) / 255)
    hits++
  }
  assert.ok(hits > 0)
})
test('高度圖五檔切換、移動與傳送後，解碼與 CPU 相符', () => {
  const u = {
    wxRoof: {},
    wxOrigin: {
      value: {
        set(x, y, z) {
          Object.assign(this, { x, y, z })
        },
      },
    },
  }
  const map = atlas(
    {
      DataTexture: class {
        constructor(data) {
          this.image = { data }
        }
        dispose() {}
      },
    },
    u,
  )
  for (const [, n, size] of Object.values(levels)) {
    for (const x of [35, 43, 480, 30]) {
      for (let i = 0; i < 500; i++) map.update(roofs, x, 20, n, size)
      const o = u.wxOrigin.value
      assert.equal(o.z, 1 / size)
      const a = u.wxRoof.value.image.data
      for (let j = 0; j < n; j += 7)
        for (let i = 0; i < n; i += 7) {
          const h = roofs.top(o.x + ((i + 0.5) * size) / n, o.y + ((j + 0.5) * size) / n)
          const k = (j * n + i) * 4
          assert.ok(Math.abs((256 * a[k] + a[k + 1]) / 100 - 128 - h) < 0.00501)
        }
    }
  }
})
