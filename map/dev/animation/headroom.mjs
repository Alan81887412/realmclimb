import { wolf, bone } from './species.mjs'
// 以角色側軸分配頸部與頭部的俯仰，保留左右觀察與側傾。
export function headroom(T, rig, chain) {
  const names = (rig.species ?? wolf).neck
  if (!names) return null
  if (names.length !== 3) throw Error('頸部修正需要兩節頸骨與頭骨')
  const [neck, throat, head] = chain ?? names.map((name) => bone(rig.root, name))
  const axis = new T.Vector3(),
    v = new T.Vector3(),
    q = new T.Quaternion(),
    turn = new T.Quaternion()
  function pitch(b, r) {
    b.parent.getWorldQuaternion(q).invert()
    b.quaternion.premultiply(turn.setFromAxisAngle(v.copy(axis).applyQuaternion(q), r))
    b.updateMatrixWorld(true)
  }
  const angle = (b) => 2 * Math.atan2(b.quaternion.x, b.quaternion.w)
  return (blend = 1) => {
    axis.set(1, 0, 0).applyQuaternion(rig.root.getWorldQuaternion(q))
    const a = angle(neck),
      b = angle(throat),
      c = angle(head)
    const excess = Math.max(0, -c - 0.36)
    const sum = a + b - excess * 0.8
    pitch(neck, (sum * 0.6 - a) * blend)
    pitch(throat, (sum * 0.4 - b) * blend)
    pitch(head, excess * blend)
  }
}
