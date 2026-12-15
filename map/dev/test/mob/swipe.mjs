// 豹撲擊 01 的預備與甩爪，切在翻身之前。保留來源首格並給切段獨立識別碼。
import fs from 'node:fs'
const raw = JSON.parse(fs.readFileSync('map/dev/assets_src/lynx_meshy/lynx_meshy.json'))
const clip = raw.L_leopard_skill2
clip.name = 'tiger_swipe'
clip.uuid = '2bcb6881-6ae5-4a8e-896b-3aab53cc18a5'
clip.duration = 1.3
for (const t of clip.tracks) {
  const w = t.values.length / t.times.length
  t.times = t.times.filter((x) => x <= 1.30001)
  t.values = t.values.slice(0, w * t.times.length)
}
const file = 'map/c/lynx_meshy.json'
const original = fs.readFileSync(file, 'utf8').trimEnd()
const out = JSON.parse(original)
const keys = Object.keys(out)
if (out.tiger_swipe && keys.at(-1) !== 'tiger_swipe') throw Error('爪擊位置已改變，請先核對片段排列')
const prefix = out.tiger_swipe
  ? original.slice(0, original.lastIndexOf(',"tiger_swipe":'))
  : original.slice(0, -1)
const result = prefix + ',"tiger_swipe":' + JSON.stringify(clip) + '}'
if (!JSON.parse(result).tiger_swipe) throw Error('輸出不完整')
fs.writeFileSync(file, result)
