// 原始網格的鬃毛、耳緣及口鼻有極小的靜姿交叉。接縫同位置頂點一起移動。
// 每組為索引、靜姿第一點位置、遊戲毫米位移。只處理此版模型，換模後須重驗。
const edits = {
  boar: [
    [
      [6212, 6213, 6214, 6259, 6260],
      [-0.151119, 0.064692, 0.650202],
      [-0.1155, 0.1155, -0.1155],
    ],
    [
      [2449, 2450, 2451],
      [-0.108763, 0.389624, 0.457329],
      [-0.2887, -0.2887, -0.2887],
    ],
    [
      [641, 642, 643, 686, 796],
      [0.103609, 0.38775, 0.458918],
      [-1, -1, -1],
    ],
    [
      [370, 371, 372],
      [0.155052, 0.328837, 0.588234],
      [2.5, -2.5, 0],
    ],
    [
      [4825, 4899, 5760, 5761],
      [0.102678, 0.013906, 0.751525],
      [9, 0, 0],
    ],
  ],
  lynx: [
    [[2221], [-0.123854, 0.190367, 0.800647], [0.2887, -0.2887, -0.2887]],
    [
      [2040, 2041, 2042, 2043],
      [-0.094791, 0.178944, 0.818198],
      [0, 0.1414, -0.1414],
    ],
    [
      [58, 59, 60],
      [0.057648, 0.118877, 0.845607],
      [-0.1155, 0.1155, -0.1155],
    ],
    [
      [700, 701, 702, 827, 828],
      [0.129587, 0.4149, 0.652968],
      [-0.1155, 0.1155, 0.1155],
    ],
  ],
}
const adjusted = new WeakMap()
export function headClearance(skin, s) {
  const g = skin.geometry
  if (!adjusted.has(g)) {
    const p = g.attributes.position,
      patch = edits[s]
    if (!patch || p.count !== (s === 'boar' ? 12476 : 13127)) return false
    for (const [ids, [x, y, z]] of patch)
      for (const i of ids) {
        if (Math.hypot(p.getX(i) - x, p.getY(i) - y, p.getZ(i) - z) > 0.00002) return false
      }
    // 只複製一次，所有近景實例共享修正後的幾何。
    const result = g.clone(),
      a = result.attributes.position
    const mm = 0.001 / (s === 'boar' ? 1.3426812857 : 0.7131506679)
    for (const [ids, , [x, y, z]] of patch)
      for (const i of ids) {
        a.setXYZ(i, a.getX(i) + x * mm, a.getY(i) + y * mm, a.getZ(i) + z * mm)
      }
    adjusted.set(g, result)
    adjusted.set(result, result)
  }
  skin.geometry = adjusted.get(g)
  return true
}
