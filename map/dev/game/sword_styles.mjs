// 單手劍的三把：原劍（創角就有、不出售）、青鋼、赤銅。
// 12-17 製作人：買劍要真的變強，整備階級與獸飾跟著每一把劍（照「0.6 設計定案：獵人的手藝」第 5 節），
// 換新劍要重新整備；不用的劍可以找布洛克熔掉，拿回這把用掉的整備素材 10%～50%。
// wp：在本體 arsenal.js 武器架上的編號（P.wps 的鍵，0～11 內）｜base：劍本身的傷害加成（和整備階級相乘）
// model：自己的模型（m/<model>.json，製作人 Meshy 建模）；沒有就用原劍 SW1 依 tint 染色
// 缺值或未知款式一律當原劍。
export const ORIGINAL = { id: 'plain', name: '原劍', tint: 0xffffff, wp: 0, base: 0 }
export const SWORDS = [
  { id: 'steel', name: '青鋼', tint: 0x65c3e8, price: 60, wp: 1, base: 0.10, model: 'SW2', icon: 'sword_steel' },
  { id: 'copper', name: '赤銅', tint: 0xff8154, price: 120, wp: 2, base: 0.18, model: 'SW3', icon: 'sword_copper' },
]
export const ALL_SWORDS = [ORIGINAL, ...SWORDS]
export const swordStyle = id => SWORDS.find(s => s.id === id) || ORIGINAL
export const swordByWp = wp => ALL_SWORDS.find(s => s.wp === wp) || ORIGINAL
// 熔掉返還（本體 data06.js MELT_BACK 是固定三分之一）：12-17 10:56 製作人改成機率性返還，
// 每種素材各自隨機返還 10%～50%，無條件捨去、每種至少 1 個（文件原規則）。只在地圖試玩版改，不動 js/
export const MELT_MIN = 0.1, MELT_MAX = 0.5
