// 地圖平面 x 向東、y 向北。繪製時才換成 (x, h, -y)。
export const clamp = (x, a, b) => Math.min(b, Math.max(a, x))
export function smooth(a, b, x) {
  const u = clamp((x - a) / (b - a), 0, 1)
  return u * u * (3 - 2 * u)
}
export function random(seed) {
  return () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296
}
const { sin, cos, abs, hypot } = Math
export function creek(x, y) {
  const t = Math.max(0, 510 - x)
  return (y - 145 - 0.00265 * t * t - 6 * sin(x * 0.05)) / hypot(1, 0.0053 * t + 0.3 * cos(x * 0.05))
}
export const water = 3.4
function height(x, y) {
  const bank = abs(creek(x, y))
  const hills =
    6.4 +
    1.8 * sin(x * 0.044) * cos(y * 0.055) +
    1.4 * cos(x * 0.031 + y * 0.046) +
    0.65 * sin(x * 0.118 + y * 0.05) * sin(y * 0.09)
  const field = 2.72 + 0.7 * smooth(0, 5, bank) + (hills - 3.42) * smooth(5, 27, bank)
  const city = smooth(456, 484, x) * smooth(150, 170, y) * smooth(360, 320, y)
  return field + (6 - field) * city
}
// 同一份高程供網格與碰撞使用，對角線連接西北與東南。
export const grid = 2,
  stride = 401
const heights = new Float32Array(stride * 301)
for (let j = 0; j <= 300; j++)
  for (let i = 0; i < stride; i++) heights[j * stride + i] = height(i * grid, j * grid)
export function ground(x, y) {
  const u = x / grid,
    v = y / grid,
    i = Math.min(stride - 2, Math.floor(u)),
    j = Math.min(299, Math.floor(v)),
    a = u - i,
    b = v - j,
    k = j * stride + i
  const sw = heights[k],
    se = heights[k + 1],
    nw = heights[k + stride],
    ne = heights[k + stride + 1]
  return a + b <= 1 ? sw + (se - sw) * a + (nw - sw) * b : ne + (nw - ne) * (1 - a) + (se - ne) * (1 - b)
}
export function path(x, y) {
  const lane = 245 + 5 * sin((488 - x) * 0.027)
  return Math.min(
    abs(y - lane) - 3.5 + Math.max(0, 260 - x, x - 558),
    abs(x - 330 - 5 * sin((y - 250) * 0.05)) - 2 + Math.max(0, 120 - y, y - 250),
    abs(y - 120) - 1.8 + Math.max(0, 290 - x, x - 330),
    abs(x - 260) - 2 + Math.max(0, 245 - y, y - 330),
  )
}
export const landmarks = [
  ['營火廣場', 558, 232],
  ['回潮鐘樓', 565, 255],
  ['委託板', 546, 244],
  ['落信郵筒', 572, 230],
  ['郵管站', 588, 232],
  ['西門', 488, 245],
  ['廢棄郵筒', 420, 250],
  ['梅朵原花海', 340, 260],
  ['掘獸巢', 290, 120],
  ['巡守哨', 260, 330],
  ['牧場', 389, 294],
]
export const props = [],
  solids = []
// 以局部半寬、半深及圓角半徑描述足跡。模型正面為南，正角朝東轉。
export function shape(x, y, w, d, h, angle = 0, r = 0) {
  return {
    x,
    y,
    a: w / 2 - r,
    b: d / 2 - r,
    r,
    c: cos(angle),
    s: sin(angle),
    top: ground(x, y) + h,
    reach: hypot(w, d) / 2,
  }
}
function add(id, x, y, w, d, h, angle = 0, round = false, sink = 0) {
  props.push({ id, x, y, w, d, h, angle, sink })
  const r = round ? Math.min(w, d) / 2 : 0
  solids.push({ ...shape(x, y, w, d, h, angle, r), id })
}
const pi = Math.PI
add('A07', 588, 232, 16, 14, 9, -pi / 2)
add('A08', 565, 255, 10, 10, 30)
add('A36', 546, 244, 3, 0.85, 2.6, pi / 4)
add('A30', 572, 230, 1.65, 1.65, 3.2, 0, true)
add('A38L', 558, 232, 1.65, 1.65, 1, 0, true)
for (let i = 0; i < 16; i++) {
  const a = (i * pi) / 8
  props.push({
    id: 'A38Sf',
    x: 558 + 1.87 * sin(a),
    y: 232 + 1.87 * cos(a),
    w: 0.76,
    d: 0.64,
    h: 0.31,
    angle: a,
    sink: 0.04,
  })
}
// 柴堆與外圈獨立定義，整圈封閉，包含石塊接縫。
solids.push({ ...shape(558, 232, 4.4, 4.4, 0.36, 0, 2.2), id: 'A38Sf' })
for (let i = 0; i < 8; i++) {
  const a = ((i + 0.5) * pi) / 4
  add('A35', 558 + 14 * sin(a), 232 + 14 * cos(a), 0.87, 0.87, 4, a, true)
  if (i % 2 === 0) add('P5f', 558 + 7 * sin(a + 0.39), 232 + 7 * cos(a + 0.39), 2.6, 0.78, 1, a + 0.39)
}
for (const row of [
  ['A15f', 556, 208, 12, 8, 6, pi],
  ['A09f', 540, 292, 18, 14, 10],
  ['A13f', 515, 290, 10, 10, 9],
  ['A14f', 600, 292, 12, 10, 6],
  ['A10f', 595, 190, 22, 14, 10, pi],
  ['A18', 494, 252, 5, 5, 6],
  ['A31f', 505, 236, 0.9, 0.9, 1.4],
  ['A18', 260, 330, 5, 5, 6, 0, false, 0.45],
  ['S5', 420, 250, 1.1, 1.1, 1.7, 0, true, 0.08],
  ['MB1', 290, 120, 0.93, 0.52, 0.85],
  ['SC1f', 389, 294, 1.3, 0.65, 2.2],
  ['HB1', 395, 290, 2.6, 1.4, 1.3],
  ['HB1', 392, 289, 2.5, 1.3, 1.2],
  ['A21Cf', 382, 301, 8, 6, 5, 0, false, 0.48],
])
  add(...row)
for (let i = 0; i < 3; i++) {
  for (const side of [-1, 1]) {
    add(['A24af', 'A24bf', 'A24cf'][i], 509 + i * 13, 245 + side * 6.5, 5, 3.5, 3.6, side > 0 ? 0 : pi)
    add(['A21Af', 'A21Bf', 'A21Cf'][i], 508 + i * 13, 245 + side * 17, 8, 7, 6 + i, side > 0 ? 0 : pi)
  }
}
for (let i = 0; i < 7; i++) {
  const a = (i - 3) * 0.8
  add('HS1', 290 + 2 * sin(a), 120 + 2 * cos(a), 1.69, 0.86, 0.65, a, false, 0.12)
}
for (let i = -4; i <= 4; i++) {
  if (abs(i) > 0) add('FN1', 389 + 3 * i, 284, 3.02, 0.52, 1.42, 0, false, 0.22)
  add('FN1', 389 + 3 * i, 307, 3.02, 0.52, 1.42, 0, false, 0.22)
  if (abs(i) < 4)
    for (const x of [375.75, 402.25]) add('FN1', x, 295.5 + i * 3.25, 3.27, 0.52, 1.42, pi / 2, false, 0.22)
}
for (const side of [-1, 1]) {
  add('A18P', 488, 245 + side * 5, 2.6, 2.6, 7)
  for (let i = 0; i < 11; i++) add('WL1f', 488, 245 + side * (9 + 6 * i), 6.72, 2.4, 6, pi / 2)
  add('TW1f', 488, 245 + side * 72, 6, 6, 11)
  for (let i = 0; i < 23; i++) add('WL1f', 493 + 6 * i, 245 + side * 72, 6.72, 2.4, 6)
}
// 廣場周圍的行道樹、貨物和東街屋舍。
for (const [x, y] of [
  [537, 236],
  [541, 220],
  [574, 250],
  [576, 218],
  [550, 259],
  [582, 273],
  [605, 248],
  [524, 255],
  [528, 235],
]) {
  add('TA', x, y, 5, 5, 6.8, 0, true)
  const trunk = solids.at(-1)
  trunk.r = 0.49
}
for (const [x, y] of [
  [578, 237],
  [578, 225],
  [542, 249],
  [511, 241],
  [533, 249],
  [503, 240],
]) {
  add('P32f', x, y, 1, 1, 1.25, 0, true)
  add('P2f', x + 1.35, y, 1.55, 1.35, 1.35)
}
for (let i = 0; i < 4; i++) {
  add('A21Bf', 585 + i * 10, 266, 8, 8, 8)
  add('A21Af', 606, 212 + i * 10, 7, 7, 6, -pi / 2)
}
const rand = random(804)
for (let i = 0; i < 330; i++) {
  const x = 92 + rand() * 379,
    y = 50 + rand() * 385
  if (
    x < 102 ||
    y < 57 ||
    y > 428 ||
    path(x, y) < 5 ||
    abs(creek(x, y)) < 8 ||
    solids.some((o) => hypot(x - o.x, y - o.y) < o.reach + 5) ||
    landmarks.some(([, a, b]) => hypot(x - a, y - b) < 9)
  )
    continue
  const h = 5 + rand() * 6
  const id = x < 210 ? 'FRf' : i % 2 ? 'tree_oak' : 'tree_birch'
  const w = h * (id === 'FRf' ? 0.38 : 0.7)
  props.push({ id, x, y, w, d: w, h, angle: rand() * 6.28, sink: 0.32 })
  solids.push(shape(x, y, 0.84, 0.84, h, 0, 0.42))
}

// 西門巡守隊長。與玩家、野獸及相機共用同一碰撞體。
export const gavin = shape(494, 246, 0.9, 0.9, 1.87, 0, 0.45)
solids.push(gavin)
