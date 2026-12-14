import { wolf } from './species.mjs'
import { ease, wrap } from './timing.mjs'
// 只壓縮落腳附近的後掃。以肩胛下方的掌心為中點，避免把片段的整體前移也縮掉。
// 矢狀面內肩胛和上臂各負擔約一半水平位移；下臂局部旋轉不變、腕部抵消旋轉。
export function foreleg(T, config = wolf.shoulder) {
  const axis = new T.Vector3(),
    forward = new T.Vector3(),
    delta = new T.Vector3(),
    tmp = new T.Vector3()
  const q = new T.Quaternion(),
    parent = new T.Quaternion()
  function pitch(bone, angle) {
    bone.parent.getWorldQuaternion(parent).invert()
    q.setFromAxisAngle(tmp.copy(axis).applyQuaternion(parent), angle)
    bone.quaternion.premultiply(q)
    bone.updateMatrixWorld(true)
  }
  return (f, window, phase, k, direction, blend = 1) => {
    const distance = Math.abs(wrap(phase - window.start - window.duty / 2 + 0.5) - 0.5)
    const w = blend * ease(1 - (distance - window.duty / 2) / 0.115)
    if (!w || k === 1) return
    forward.copy(direction)
    axis.set(forward.z, 0, -forward.x)
    const shoulder = f.hip.parent
    const span =
      delta
        .setFromMatrixPosition(f.toe.matrixWorld)
        .sub(tmp.setFromMatrixPosition(shoulder.matrixWorld))
        .dot(forward) - config.span
    const y = tmp.setFromMatrixPosition(f.link.matrixWorld).y
    const reach =
      tmp.setFromMatrixPosition(shoulder.matrixWorld).y +
      tmp.setFromMatrixPosition(f.hip.matrixWorld).y -
      2 * y
    const a =
      w * T.MathUtils.clamp(((1 - k) * span) / Math.max(config.reach, reach), -config.angle, config.angle)
    pitch(shoulder, a)
    pitch(f.hip, a)
    pitch(f.link, -2 * a)
  }
}
