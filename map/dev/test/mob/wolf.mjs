// 在灰狼攝影棚執行。首版基準為 ab73c3d，雜湊覆蓋每格所有骨頭的世界矩陣。
// 同環境比較；不同平台三角函式末位可能不同，跨環境時應在兩個版本各跑一次。
import { wolf } from '../wolf/rig.mjs'
import { movement } from '../wolf/move.mjs'
import { attacks } from '../wolf/attack.mjs'
import { compare } from '../wolf/compare.mjs'
import { verify } from '../wolf/verify.mjs'
export async function regression() {
  const report = { C: await verify(await wolf()) }
  for (const key of 'DEFGH') {
    const a = await wolf(),
      bones = a.skin.skeleton.bones,
      n = { D: 600, E: 672, F: 139, G: 139, H: 201 }[key],
      data = new Float64Array(n * bones.length * 16)
    const pair = key === 'F' || key === 'G',
      start = key === 'H' ? 252 : 0
    const f = pair
      ? await compare(a, key === 'G')
      : key === 'E'
        ? attacks(a, false)
        : await movement(a, false, null, start)
    for (let i = 0; i < start + n; i++) {
      let r = a
      if (pair) r = f.pose(key === 'F' ? 2 : 1, i / n)
      else f(i)
      if (i < start) continue
      r.root.updateMatrixWorld(true)
      r.skin.skeleton.bones.forEach((b, j) =>
        data.set(b.matrixWorld.elements, 16 * ((i - start) * bones.length + j)),
      )
    }
    report[key] = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', data)))
      .map((x) => x.toString(16).padStart(2, '0'))
      .join('')
  }
  return report
}
