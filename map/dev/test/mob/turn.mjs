import { ease } from '../../animation/timing.mjs'
const flat = () => 0
const deg = Math.PI / 180
// 兩次轉身中間完全停住，第二次換方向。尖峰低於實戰的 5 rad/s。
export const pivot = {
  name: 'R',
  n: 270,
  dt: 1 / 60,
  speed: 0,
  ha: flat,
  heading: (t) => deg * (90 * ease((t - 0.52) / 0.86) - 180 * ease((t - 2.05) / 1.24)),
}
export function turns(list) {
  const tests = [pivot]
  for (const sign of [1, -1]) {
    const direction = sign > 0 ? '正' : '反'
    for (const fps of [30, 60]) {
      // 從接近 ±π 起步，故意讓傳入的歐拉角跨界。
      const heading = (t) => {
        const v = sign * (3 + Math.min(Math.max(0, t - 0.1) * 5, Math.PI))
        return Math.atan2(Math.sin(v), Math.cos(v))
      }
      tests.push({
        name: direction + fps,
        n: Math.ceil(1.18 * fps),
        dt: 1 / fps,
        speed: fps === 30 ? 0.06 : 0,
        heading,
        ha: flat,
      })
    }
    for (const a of list.filter((a) => a.M && a.M.track !== 0)) {
      for (const fps of [30, 60]) {
        tests.push({
          ...a,
          n: Math.ceil((a.n * fps) / 60),
          dt: 1 / fps,
          name: direction + a.name + fps,
          ha: flat,
          heading: (t) => {
            const wind = a.M.wind
            if (a.M.shape === 'leap') return sign * Math.min(Math.PI, 7 * Math.min(t, wind))
            return sign * (Math.min(t, 0.7 * wind) * 5 + Math.max(0, Math.min(t, wind) - 0.7 * wind) * 0.6)
          },
        })
      }
    }
  }
  return tests
}
