// 圖集只在建立播放器時生成。第一列是火星、光暈、碎石、塵土，其他三列是連續火舌。
export function atlas(T) {
  const N = 64,
    S = N * 4,
    bytes = new Uint8Array(S * S * 4)
  const mix = (a, b, t) => a + (b - a) * t
  const hash = (x, y) => {
    const s = Math.sin(x * 127.1 + y * 311.7) * 43758.545
    return s - Math.floor(s)
  }
  function noise(x, y) {
    const a = Math.floor(x),
      b = Math.floor(y),
      u = x - a,
      v = y - b
    return mix(
      mix(hash(a, b), hash(a + 1, b), u * u * (3 - 2 * u)),
      mix(hash(a, b + 1), hash(a + 1, b + 1), u * u * (3 - 2 * u)),
      v * v * (3 - 2 * v),
    )
  }
  for (let j = 0; j < S; j++)
    for (let i = 0; i < S; i++) {
      const k = 4 * Math.floor(j / N) + Math.floor(i / N),
        x = (((i % N) + 0.5) * 2) / N - 1,
        y = (((j % N) + 0.5) * 2) / N - 1,
        r = Math.hypot(x, y),
        t = (k - 4) / 11
      const n =
        0.65 * noise(4 * x + 5, 4 * y - 3 * t) +
        0.25 * noise(9 * x, 9 * y - 6 * t) +
        0.1 * noise(x * 17, y * 17 - 9 * t)
      let a = 0,
        c = 1
      if (k === 0) a = Math.pow(Math.max(0, 1 - Math.abs(x) - Math.abs(y)), 0.6)
      else if (k === 1) a = Math.exp(-r * r * 5) * (1 - r)
      else if (k === 2) {
        a = +(Math.max(Math.abs(x + 0.23 * y), Math.abs(y - 0.24 * x), Math.abs(x - y) * 0.74) < 0.72)
        c = y > 0.2 - x * 0.25 ? 1 : x < -0.2 ? 0.58 : 0.33
      } else if (k === 3) {
        a = Math.max(0, 1 - r * r) * (n * 0.96 + 0.04)
        c = 0.77 + 0.23 * n
      } else {
        const core =
          1 -
          Math.abs(x + (n - 0.5) * 0.72 + 0.16 * Math.sin(7 * y - 9 * t)) * (1.55 + 0.95 * y) -
          Math.abs(y) * 0.8
        a =
          (core + (n - 0.5) * 1.15 - 0.22 * t) *
          2.1 *
          Math.min(1, (1 - Math.abs(y)) * 5, (1 - Math.abs(x)) * 5)
        c = Math.min(1, Math.max(0, core - 0.24 * y))
      }
      const q = (j * S + i) * 4
      bytes[q] = Math.round(c * 255)
      bytes[q + 1] = bytes[q + 2] = 255
      bytes[q + 3] = Math.round(255 * Math.max(0, Math.min(1, a)))
    }
  const tex = new T.DataTexture(bytes, S, S, T.RGBAFormat)
  tex.magFilter = tex.minFilter = T.LinearFilter
  tex.needsUpdate = true
  return tex
}
