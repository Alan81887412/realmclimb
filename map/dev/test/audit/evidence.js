// 連續走測已結束。補拍時才移動相機與串流中心，固定不推進遊戲時間。
async ({ pos, eye }) => {
  const d = __dbg,
    [x, y, z] = pos,
    { renderer: r, camera: c } = d
  d.teleport(x, y)
  const draw = r.render
  try {
    r.render = () => {}
    d.frame(1, 0)
  } finally {
    r.render = draw
  }
  const E = routeData.E
  c.position.copy(E(...eye))
  c.lookAt(E(x, y, z))
  c.updateMatrixWorld(true)
  routeData.refresh()
  // 補拍隱藏主角，避免頭頂剛好擋住接縫。
  const visible = d.hero.visible
  d.hero.visible = false
  try {
    r.render(d.scene, c)
  } finally {
    d.hero.visible = visible
  }
  if (r.getContext().isContextLost()) throw Error('繪圖環境遺失')
  return r.domElement.toDataURL('image/jpeg', 0.92).split(',')[1]
}
