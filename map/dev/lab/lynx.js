// 夜鉤猞（貓科）步態表：以犬科表依體型縮放（PS）為底，再依夜鉤猞骨架調整。
// 夜鉤猞前腳綁定時幾乎打直（肩→腕伸到 99.8%）、掌長且平貼；後腳飛節綁定 115°。
import { CANID, scaleTable } from './gait.js';
const merge = (a, b) => { for (const k in b) { if (b[k] && typeof b[k] === 'object' && !Array.isArray(b[k])) merge(a[k] = a[k] || {}, b[k]); else a[k] = b[k]; } return a; };
export const LYNX_OV = {};
// 前腳：掌長 0.16 且平貼，落點往前移（撐地段以肩為中心）；後腳：飛節綁定就彎（115°），撐地飛節角加大，髖不被撐高（背才會平）；reach 0.99（貓前腳撐地接近打直）
const adj = (T) => {
  T.idle.reach = 0.99; T.idle.front.zStrike = 0.15; T.idle.rear.zStrike = -0.06; T.idle.rear.kStance = [70, 70, 70];
  for (const g of ['walk', 'trot', 'gallop', 'sprint']) { const G = T[g];
    G.reach = 0.99; G.front.zStrike += 0.08; G.rear.zStrike -= 0.04;
    G.rear.kStance = G.rear.kStance.map(k => k + 20); G.rear.kSwingMax += G.run && g !== 'trot' ? 0 : 12; }
  return T; };
export function lynxTable(PS, extra) {
  const T = adj(scaleTable(CANID, PS));
  merge(T, JSON.parse(JSON.stringify(LYNX_OV)));
  if (extra) merge(T, extra);
  return T;
}
