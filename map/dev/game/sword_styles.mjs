// 同一把單手劍的款式。原劍不出售，缺值或未知外觀一律還原。
export const ORIGINAL = { id: 'plain', name: '原劍', tint: 0xffffff }
export const SWORDS = [
  { id: 'steel', name: '青鋼', tint: 0x65c3e8, price: 20 },
  { id: 'copper', name: '赤銅', tint: 0xff8154, price: 35 },
]
export const swordStyle = id => SWORDS.find(s => s.id === id) || ORIGINAL
