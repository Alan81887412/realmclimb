// 玩家／NPC 動作清單（名稱沿用遊戲現在用的 KayKit 片段名，換模型時遊戲程式不用改）。
// 單位：模型高約 1.64（Q 版大頭比例，腿長約 0.5）。角度為度。時間秒。片段都是原地（腳往後移的速度＝設計速度，遊戲用 timeScale 對速度）。
import { K, sm, lerp } from './human.js';
const S = Math.sin, C = Math.cos, PI = Math.PI;
const hip = (a) => Object.assign(a, { hip: 1 });
const F0 = () => [0, 0, 0, 0];
// 站姿：手自然垂、微彎；腳在綁定位置
const REST = { aL: { ab: 9, sw: 4, el: 14 }, aR: { ab: 9, sw: 4, el: 14 } };
const arm = (o) => ({ ab: 9, sw: 4, el: 14, ...o });
const mixA = (A, B, u) => { const o = {}; for (const k of new Set([...Object.keys(A), ...Object.keys(B)])) o[k] = lerp(A[k] ?? 0, B[k] ?? 0, u); return o; };
// 關鍵姿勢內插：keys＝[[t, 姿勢物件]]，姿勢物件的數字、陣列、手臂物件都會平滑內插
function KP(t, keys) {
  let i = 1; while (i < keys.length && t > keys[i][0]) i++;
  if (i >= keys.length) return keys[keys.length - 1][1];
  const [a, A] = keys[i - 1], [b, B] = keys[i], u = t <= a ? 0 : sm((t - a) / (b - a));
  const o = {};
  for (const k of new Set([...Object.keys(A), ...Object.keys(B)])) {
    const x = A[k], y = B[k];
    if (Array.isArray(x) || Array.isArray(y)) { const xx = x || y.map(() => 0), yy = y || x.map(() => 0); o[k] = xx.map((v, j) => lerp(v, yy[j] ?? 0, u)); if ((x && x.hip) || (y && y.hip)) o[k].hip = 1; }
    else if (typeof (x ?? y) === 'object') o[k] = mixA(x || REST[k] || {}, y || REST[k] || {}, u);
    else o[k] = lerp(x ?? 0, y ?? 0, u);
  }
  return o;
}
const base = (P) => ({ fL: F0(), fR: F0(), ...REST, ...P });

// ---------- 移動 ----------
// 跑步：週期 0.66 秒（兩步）、撐地 34%、設計速度 2.3（遊戲用 timeScale 對到角色實際速度）
const RUN = { T: 0.66, duty: 0.34, v: 2.3, lift: 0.24 };
// 跑步腳軌跡（真人跑步）：撐地＝腳跟先著地→全掌→腳尖推離；擺盪＝腳跟往後上踢向屁股 → 膝蓋往前帶、腳從髖下高高經過 → 小腿往前伸 → 落地
// 回傳 [z 相對前後（-0.5～0.5 步幅）, y 高（比例）, 腳掌俯仰]；s＝擺盪進度 0~1
const SWING = [[0, -0.5, 0, -30], [0.22, -0.62, 0.85, -75], [0.5, -0.05, 1.0, -35], [0.78, 0.5, 0.45, 5], [0.92, 0.56, 0.12, 15], [1, 0.5, 0, 10]];
function swingAt(u) { let i = 1; while (i < SWING.length - 1 && u > SWING[i][0]) i++;
  const A = SWING[i - 1], B = SWING[i], w = (u - A[0]) / (B[0] - A[0]), k = w * w * (3 - 2 * w);
  return [lerp(A[1], B[1], k), lerp(A[2], B[2], k), lerp(A[3], B[3], k)]; }
function runLegs(t, G, dir = [0, 1]) {      // dir＝移動方向（x 側、z 前），腳往反方向撐
  const Sd = G.v * G.duty * G.T, o = {};
  for (const [s, off] of [['L', 0], ['R', 0.5]]) { const ph = ((t / G.T + off) % 1 + 1) % 1; let a, y = 0, pitch = 0;
    if (ph < G.duty) { const u = ph / G.duty; a = 0.5 - u; pitch = u < 0.15 ? lerp(10, 0, u / 0.15) : u > 0.7 ? lerp(0, -30, (u - 0.7) / 0.3) : 0; }
    else if (G.simple) { const u = (ph - G.duty) / (1 - G.duty); a = -0.5 + sm(u); y = G.lift * S(PI * u); pitch = lerp(-25, 10, u); }      // 側跑、倒退：腳不往後踢，免得兩腳交叉
    else { const [z, yy, p] = swingAt((ph - G.duty) / (1 - G.duty)); a = z; y = G.lift * yy; pitch = p; }
    o['f' + s] = [dir[0] * Sd * a, y, dir[1] * Sd * a, dir[1] >= 0 ? pitch : -pitch * 0.4]; }
  return o;
}
function runAt(t) { const ph = t / RUN.T, L = runLegs(t, RUN), s2 = S(2 * PI * ph);
  // 撐地中段（ph 0.17、0.67）身體最低，騰空（0.42、0.92）最高
  return { ...L, hy: -0.045 - 0.025 * C(4 * PI * (ph - 0.17)), pitch: 7, spine: [8, -12 * s2, 0], yaw: 7 * s2, head: [-10, 9 * s2],
    aL: arm({ sw: -50 * s2 + 12, ab: 14, el: 95 + 10 * s2 }), aR: arm({ sw: 50 * s2 + 12, ab: 14, el: 95 - 10 * s2 }) }; }
const WB = { T: 1.0, duty: 0.6, v: 1.0, lift: 0.08, simple: true };
function backAt(t) { const ph = t / WB.T, L = runLegs(t, WB, [0, -1]), s2 = S(2 * PI * ph);
  return { ...L, hy: -0.015 + 0.01 * C(4 * PI * ph), spine: [-4, -5 * s2, 0], head: [4, 0], aL: arm({ sw: 15 * s2, el: 25 }), aR: arm({ sw: -15 * s2, el: 25 }) }; }
// 12-11 往前走（NPC 散步用）：週期 0.9 秒（兩步）、撐地 60%、設計速度 1.0 m/s（Q 版腿長約 0.5，步頻約每分 133 步）
// 腳：腳跟先著地→全掌→腳尖推離；身體在單腳撐地中段最高、雙腳撐地最低；手和對側腳同向擺（sw 負＝往前，同跑步）；骨盆跟著前腳轉、肩膀反轉、頭穩住朝前
const WK = { T: 0.9, duty: 0.6, v: 1.0, lift: 0.09, simple: true };
function walkAt(t) { const ph = t / WK.T, L = runLegs(t, WK, [0, 1]), c2 = C(2 * PI * ph);
  return { ...L, hy: -0.02 + 0.011 * C(4 * PI * (ph - 0.3)), pitch: 2, spine: [2.5, 5 * c2, 0], yaw: -4 * c2, head: [-1.5, 2.5 * c2],
    aL: arm({ sw: 4 + 17 * c2, ab: 8, el: 16 + 6 * (1 + c2) }), aR: arm({ sw: 4 - 17 * c2, ab: 8, el: 16 + 6 * (1 - c2) }) }; }
const SF = { T: 0.6, duty: 0.4, v: 1.8, lift: 0.14, simple: true };
function strafeAt(t, m) {      // m＝+1 往左、-1 往右；側併步，兩腳一前一後交替
  const ph = t / SF.T, L = runLegs(t, SF, [m, 0]), s2 = S(2 * PI * ph);
  L.fL[2] += 0.05; L.fR[2] -= 0.05;
  return { ...L, hy: -0.04 + 0.02 * C(4 * PI * ph), roll: -m * 5, spine: [8, 0, m * 4], head: [-4, 0], aL: arm({ sw: 20 + 10 * s2, ab: 18, el: 80 }), aR: arm({ sw: 20 - 10 * s2, ab: 18, el: 80 }) };
}
// ---------- 攻擊用姿勢 ----------
const GUARD1 = { aR: arm({ sw: 35, ab: 25, el: 70, tw: 20 }), aL: arm({ sw: 20, ab: 15, el: 60 }) };      // 單手武器備戰
const STANCE = { fL: [0.04, 0, 0.1, 0, 0], fR: [-0.04, 0, -0.1, 0, 0], hy: -0.04 };
const step = (z, t, a, b) => K(t, [[a, 0], [b, z]]);

export const HUMAN_SC = {
  // 待機：呼吸、重心左右慢慢換、頭偶爾轉
  Idle: { dur: 4, at: (t) => base({ hy: -0.005 + 0.004 * S(t * 2.2), hx: 0.012 * S(t * 0.8), roll: 1.2 * S(t * 0.8), spine: [1.5 * S(t * 2.2), 0, 0], head: [0, 10 * S(t * 0.7)],
    aL: arm({ sw: 4 + 2 * S(t * 2.2), el: 14 }), aR: arm({ sw: 4 + 2 * S(t * 2.2 + 0.3), el: 14 }) }) },
  // 雙手武器待機：開步、膝微彎、身體側身、兩手握在身前
  '2H_Melee_Idle': { dur: 3, at: (t) => ({ fL: [0.06, 0, 0.14, 0, 10], fR: [-0.06, 0, -0.12, 0, -20], hy: -0.06 + 0.004 * S(t * 2.1), yaw: -15, spine: [8 + S(t * 2.1), 10, 0], head: [-4, 12],
    aR: arm({ sw: 40, ab: 5, hz: 35, el: 75, tw: 30 }), aL: arm({ sw: 45, ab: 5, hz: 45, el: 85, tw: 40 }), gL: 0.8, gR: 0.8 }) },
  Running_A: { dur: 2 * RUN.T, at: runAt },
  Walking_A: { dur: 2 * WK.T, at: walkAt },
  Walking_Backwards: { dur: 2 * WB.T, at: backAt },
  Running_Strafe_Left: { dur: 2 * SF.T, at: (t) => strafeAt(t, 1) },
  Running_Strafe_Right: { dur: 2 * SF.T, at: (t) => strafeAt(t, -1) },
  // 空中（循環）：膝往上收、手張開保持平衡
  Jump_Idle: { dur: 1.2, at: (t) => ({ fL: [0, 0.22, 0.08, -10], fR: [0, 0.14, -0.06, 20], hy: 0.15 + 0.01 * S(t * 5), spine: [6, 0, 0], aL: arm({ sw: 30 + 5 * S(t * 5), ab: 45, el: 50 }), aR: arm({ sw: 10 - 5 * S(t * 5), ab: 50, el: 40 }) }) },
  // 跳一下（原地）：蹲 → 蹬起 → 空中收腳 → 落地緩衝
  Jump_Full_Short: { dur: 1.1, at: (t) => KP(t, [[0, base({})], [0.22, base({ hy: -0.12, spine: [15, 0, 0], aL: arm({ sw: -30, el: 30 }), aR: arm({ sw: -30, el: 30 }) })],
    [0.38, base({ hy: 0.22, fL: [0, 0.1, 0, -40], fR: [0, 0.1, 0, -40], aL: arm({ sw: 60, ab: 30, el: 30 }), aR: arm({ sw: 60, ab: 30, el: 30 }) })],
    [0.6, base({ hy: 0.3, fL: [0, 0.28, 0.06, -10], fR: [0, 0.24, -0.02, -10], aL: arm({ sw: 30, ab: 45, el: 50 }), aR: arm({ sw: 20, ab: 45, el: 50 }) })],
    [0.78, base({ hy: 0.02, aL: arm({ sw: 20, ab: 30 }), aR: arm({ sw: 20, ab: 30 }) })], [0.9, base({ hy: -0.1, spine: [14, 0, 0], aL: arm({ sw: 25, ab: 20, el: 40 }), aR: arm({ sw: 25, ab: 20, el: 40 }) })], [1.1, base({})]]) },
  // ---------- 單手武器（右手） ----------
  '1H_Melee_Attack_Chop': { dur: 1.0, at: (t) => KP(t, [[0, base({ ...GUARD1 })],
    [0.3, base({ ...STANCE, spine: [-8, -10, 0], aR: arm({ sw: 135, ab: 45, el: 70, tw: 10 }), aL: arm({ sw: 30, ab: 30, el: 50 }), head: [-6, 0] })],
    [0.45, base({ ...STANCE, fL: [0.04, 0, 0.2, 0, 0], hy: -0.08, spine: [22, 6, 0], aR: arm({ sw: 40, ab: 10, el: 10, tw: 0 }), aL: arm({ sw: -20, ab: 25, el: 40 }), head: [10, 0] })],
    [0.65, base({ ...STANCE, fL: [0.04, 0, 0.2, 0, 0], hy: -0.08, spine: [20, 4, 0], aR: arm({ sw: 30, ab: 12, el: 15 }), aL: arm({ sw: -15, ab: 25, el: 40 }) })], [1.0, base({ ...GUARD1 })]]) },
  '1H_Melee_Attack_Slice_Diagonal': { dur: 1.0, at: (t) => KP(t, [[0, base({ ...GUARD1 })],
    [0.3, base({ ...STANCE, yaw: -20, spine: [-4, -30, 6], aR: arm({ sw: 120, ab: 70, el: 60, tw: 40 }), aL: arm({ sw: 30, ab: 20, el: 60 }) })],
    [0.45, base({ ...STANCE, yaw: 15, spine: [18, 30, -6], hy: -0.07, aR: arm({ sw: 35, ab: 5, hz: 70, el: 15, tw: -20 }), aL: arm({ sw: -15, ab: 30, el: 40 }) })],
    [0.65, base({ ...STANCE, yaw: 15, spine: [15, 28, -4], hy: -0.07, aR: arm({ sw: 30, ab: 5, hz: 65, el: 20 }), aL: arm({ sw: -10, ab: 30, el: 40 }) })], [1.0, base({ ...GUARD1 })]]) },
  '1H_Melee_Attack_Slice_Horizontal': { dur: 1.0, at: (t) => KP(t, [[0, base({ ...GUARD1 })],
    [0.3, base({ ...STANCE, yaw: -25, spine: [2, -40, 0], aR: arm({ sw: 10, ab: 85, hz: -30, el: 50, tw: 60 }), aL: arm({ sw: 40, ab: 15, hz: 30, el: 60 }) })],
    [0.45, base({ ...STANCE, yaw: 20, spine: [8, 40, 0], aR: arm({ sw: 10, ab: 85, hz: 110, el: 10, tw: 60 }), aL: arm({ sw: -10, ab: 40, el: 30 }) })],
    [0.65, base({ ...STANCE, yaw: 20, spine: [8, 38, 0], aR: arm({ sw: 10, ab: 75, hz: 105, el: 20, tw: 50 }), aL: arm({ sw: -10, ab: 35, el: 30 }) })], [1.0, base({ ...GUARD1 })]]) },
  '1H_Melee_Attack_Stab': { dur: 0.9, at: (t) => KP(t, [[0, base({ ...GUARD1 })],
    [0.28, base({ ...STANCE, yaw: -20, spine: [-2, -25, 0], aR: arm({ sw: -15, ab: 20, el: 110, tw: 70 }), aL: arm({ sw: 45, ab: 20, el: 50 }) })],
    [0.4, base({ fL: [0.04, 0, 0.26, 0, 0], fR: [-0.04, 0, -0.14, 0, 0], hy: -0.1, yaw: 15, spine: [14, 25, 0], aR: arm({ sw: 85, ab: 8, el: 0, tw: 70 }), aL: arm({ sw: -25, ab: 25, el: 30 }) })],
    [0.6, base({ fL: [0.04, 0, 0.26, 0, 0], fR: [-0.04, 0, -0.14, 0, 0], hy: -0.1, yaw: 15, spine: [12, 22, 0], aR: arm({ sw: 80, ab: 8, el: 8, tw: 70 }), aL: arm({ sw: -20, ab: 25, el: 30 }) })], [0.9, base({ ...GUARD1 })]]) },
  // ---------- 雙手武器 ----------
  '2H_Melee_Attack_Chop': { dur: 1.25, at: (t) => KP(t, [[0, HUMAN_SC_2H()],
    [0.4, base({ fL: [0.06, 0, 0.1, 0, 0], fR: [-0.06, 0, -0.12, 0, 0], hy: -0.03, spine: [-12, 0, 0], head: [-10, 0], aR: arm({ sw: 140, ab: 30, hz: 25, el: 55 }), aL: arm({ sw: 140, ab: 25, hz: 35, el: 65 }) })],
    [0.58, base({ fL: [0.06, 0, 0.24, 0, 0], fR: [-0.06, 0, -0.12, 0, 0], hy: -0.14, spine: [30, 0, 0], head: [12, 0], aR: arm({ sw: 45, ab: 5, hz: 25, el: 10 }), aL: arm({ sw: 45, ab: 5, hz: 35, el: 20 }) })],
    [0.85, base({ fL: [0.06, 0, 0.24, 0, 0], fR: [-0.06, 0, -0.12, 0, 0], hy: -0.14, spine: [28, 0, 0], aR: arm({ sw: 35, ab: 5, hz: 25, el: 15 }), aL: arm({ sw: 35, ab: 5, hz: 35, el: 25 }) })], [1.25, HUMAN_SC_2H()]]) },
  '2H_Melee_Attack_Slice': { dur: 1.25, at: (t) => KP(t, [[0, HUMAN_SC_2H()],
    [0.4, base({ fL: [0.06, 0, 0.12, 0, 0], fR: [-0.06, 0, -0.12, 0, 0], hy: -0.06, yaw: -35, spine: [0, -40, 0], aR: arm({ sw: 60, ab: 60, hz: -10, el: 50, tw: 50 }), aL: arm({ sw: 60, ab: 30, hz: 20, el: 80, tw: 50 }) })],
    [0.58, base({ fL: [0.06, 0, 0.2, 0, 20], fR: [-0.06, 0, -0.12, 0, 0], hy: -0.1, yaw: 30, spine: [10, 40, 0], aR: arm({ sw: 40, ab: 30, hz: 100, el: 10 }), aL: arm({ sw: 40, ab: 10, hz: 110, el: 25 }) })],
    [0.85, base({ fL: [0.06, 0, 0.2, 0, 20], fR: [-0.06, 0, -0.12, 0, 0], hy: -0.1, yaw: 30, spine: [8, 38, 0], aR: arm({ sw: 35, ab: 25, hz: 95, el: 15 }), aL: arm({ sw: 35, ab: 10, hz: 105, el: 30 }) })], [1.25, HUMAN_SC_2H()]]) },
  '2H_Melee_Attack_Stab': { dur: 1.1, at: (t) => KP(t, [[0, HUMAN_SC_2H()],
    [0.35, base({ fL: [0.06, 0, 0.1, 0, 0], fR: [-0.06, 0, -0.16, 0, 0], hy: -0.08, yaw: -20, spine: [0, -20, 0], aR: arm({ sw: 0, ab: 15, hz: 30, el: 110, tw: 70 }), aL: arm({ sw: 20, ab: 10, hz: 40, el: 100, tw: 70 }) })],
    [0.5, base({ fL: [0.06, 0, 0.3, 0, 0], fR: [-0.06, 0, -0.16, 0, 0], hy: -0.14, yaw: 10, spine: [18, 10, 0], aR: arm({ sw: 80, ab: 5, hz: 20, el: 5, tw: 70 }), aL: arm({ sw: 75, ab: 5, hz: 35, el: 25, tw: 70 }) })],
    [0.75, base({ fL: [0.06, 0, 0.3, 0, 0], fR: [-0.06, 0, -0.16, 0, 0], hy: -0.14, yaw: 10, spine: [16, 8, 0], aR: arm({ sw: 75, ab: 5, hz: 20, el: 10, tw: 70 }), aL: arm({ sw: 70, ab: 5, hz: 35, el: 30, tw: 70 }) })], [1.1, HUMAN_SC_2H()]]) },
  // 迴旋斬（一圈）：身體整個轉 360°、雙手持武器往外伸
  '2H_Melee_Attack_Spin': { dur: 1.3, at: (t) => { const u = K(t, [[0.25, 0], [0.85, 1]]), wind = K(t, [[0, 0], [0.25, 1], [0.35, 0]]);
    const P = KP(t, [[0, HUMAN_SC_2H()], [0.25, base({ hy: -0.1, spine: [6, -35, 0], aR: arm({ sw: 40, ab: 70, hz: -20, el: 30 }), aL: arm({ sw: 40, ab: 40, hz: 20, el: 50 }) })],
      [0.4, base({ hy: -0.1, spine: [6, 20, 0], aR: arm({ sw: 20, ab: 85, hz: 20, el: 10 }), aL: arm({ sw: 30, ab: 50, hz: 70, el: 30 }) })], [0.85, base({ hy: -0.1, spine: [6, 20, 0], aR: arm({ sw: 20, ab: 85, hz: 20, el: 10 }), aL: arm({ sw: 30, ab: 50, hz: 70, el: 30 }) })], [1.3, HUMAN_SC_2H()]]);
    return { ...P, yaw: (P.yaw || 0) - 25 * wind + 360 * u, fL: spinFeet(u, 1), fR: spinFeet(u, -1) }; } },
  // 連續旋轉（循環）：每 0.6 秒一圈
  '2H_Melee_Attack_Spinning': { dur: 1.2, at: (t) => { const u = t / 0.6;
    return { ...base({ hy: -0.1, spine: [6, 20, 0], aR: arm({ sw: 20, ab: 85, hz: 20, el: 10 }), aL: arm({ sw: 30, ab: 50, hz: 70, el: 30 }) }), yaw: 360 * u, fL: spinFeet(u, 1), fR: spinFeet(u, -1) }; } },
  // ---------- 雙持 ----------
  Dualwield_Melee_Attack_Chop: { dur: 1.0, at: (t) => KP(t, [[0, base({ ...DUAL() })],
    [0.3, base({ ...STANCE, spine: [-10, 0, 0], aR: arm({ sw: 135, ab: 45, el: 60 }), aL: arm({ sw: 135, ab: 45, el: 60 }) })],
    [0.45, base({ ...STANCE, fL: [0.04, 0, 0.2, 0, 0], hy: -0.1, spine: [24, 0, 0], aR: arm({ sw: 35, ab: 15, el: 10 }), aL: arm({ sw: 35, ab: 15, el: 10 }) })],
    [0.65, base({ ...STANCE, fL: [0.04, 0, 0.2, 0, 0], hy: -0.1, spine: [22, 0, 0], aR: arm({ sw: 30, ab: 15, el: 15 }), aL: arm({ sw: 30, ab: 15, el: 15 }) })], [1.0, base({ ...DUAL() })]]) },
  Dualwield_Melee_Attack_Slice: { dur: 1.0, at: (t) => KP(t, [[0, base({ ...DUAL() })],
    [0.3, base({ ...STANCE, spine: [4, 0, 0], aR: arm({ sw: 40, ab: 20, hz: 70, el: 50, tw: 40 }), aL: arm({ sw: 40, ab: 20, hz: 70, el: 50, tw: 40 }) })],
    [0.45, base({ ...STANCE, hy: -0.08, spine: [12, 0, 0], aR: arm({ sw: 30, ab: 85, hz: -20, el: 10 }), aL: arm({ sw: 30, ab: 85, hz: -20, el: 10 }) })],
    [0.65, base({ ...STANCE, hy: -0.08, spine: [10, 0, 0], aR: arm({ sw: 25, ab: 80, hz: -15, el: 15 }), aL: arm({ sw: 25, ab: 80, hz: -15, el: 15 }) })], [1.0, base({ ...DUAL() })]]) },
  Dualwield_Melee_Attack_Stab: { dur: 1.0, at: (t) => KP(t, [[0, base({ ...DUAL() })],
    [0.25, base({ ...STANCE, yaw: -15, spine: [0, -20, 0], aR: arm({ sw: -10, ab: 20, el: 110, tw: 70 }), aL: arm({ sw: 60, ab: 10, hz: 20, el: 20, tw: 70 }) })],
    [0.38, base({ ...STANCE, fL: [0.04, 0, 0.22, 0, 0], hy: -0.08, yaw: 15, spine: [12, 22, 0], aR: arm({ sw: 85, ab: 5, el: 0, tw: 70 }), aL: arm({ sw: -5, ab: 20, el: 100, tw: 70 }) })],
    [0.52, base({ ...STANCE, fL: [0.04, 0, 0.22, 0, 0], hy: -0.08, yaw: -15, spine: [12, -22, 0], aR: arm({ sw: -5, ab: 20, el: 100, tw: 70 }), aL: arm({ sw: 85, ab: 5, el: 0, tw: 70 }) })],
    [0.7, base({ ...STANCE, fL: [0.04, 0, 0.22, 0, 0], hy: -0.08, yaw: -10, spine: [10, -18, 0], aR: arm({ sw: 10, ab: 20, el: 90 }), aL: arm({ sw: 75, ab: 5, el: 10, tw: 70 }) })], [1.0, base({ ...DUAL() })]]) },
  // ---------- 法術 ----------
  Spellcast_Raise: { dur: 1.4, at: (t) => KP(t, [[0, base({})], [0.35, base({ hy: -0.05, spine: [10, 0, 0], aL: arm({ sw: 40, ab: 20, hz: 40, el: 90 }), aR: arm({ sw: 40, ab: 20, hz: 40, el: 90 }), gL: 0.3, gR: 0.3 })],
    [0.7, base({ hy: 0.02, spine: [-12, 0, 0], head: [-25, 0], aL: arm({ sw: 165, ab: 25, el: 15 }), aR: arm({ sw: 165, ab: 25, el: 15 }), gL: 0.1, gR: 0.1 })],
    [1.05, base({ hy: 0.02, spine: [-10, 0, 0], head: [-22, 0], aL: arm({ sw: 160, ab: 28, el: 20 }), aR: arm({ sw: 160, ab: 28, el: 20 }), gL: 0.1, gR: 0.1 })], [1.4, base({})]]) },
  Spellcast_Shoot: { dur: 0.9, at: (t) => KP(t, [[0, base({})], [0.25, base({ ...STANCE, yaw: -20, spine: [0, -25, 0], aR: arm({ sw: 30, ab: 30, el: 120, tw: 40 }), aL: arm({ sw: 40, ab: 20, hz: 20, el: 60 }), gR: 0.3 })],
    [0.38, base({ ...STANCE, fL: [0.04, 0, 0.18, 0, 0], hy: -0.06, yaw: 10, spine: [10, 15, 0], aR: arm({ sw: 90, ab: 5, el: 0, tw: -30, wr: -40 }), aL: arm({ sw: -10, ab: 25, el: 40 }), gR: 0 })],
    [0.6, base({ ...STANCE, fL: [0.04, 0, 0.18, 0, 0], hy: -0.06, yaw: 10, spine: [8, 12, 0], aR: arm({ sw: 85, ab: 5, el: 5, tw: -30, wr: -40 }), aL: arm({ sw: -10, ab: 25, el: 40 }), gR: 0 })], [0.9, base({})]]) },
  // ---------- 其他戰鬥 ----------
  Unarmed_Melee_Attack_Kick: { dur: 1.0, at: (t) => KP(t, [[0, base({})], [0.28, base({ hy: -0.03, fR: [0, 0.2, 0.08, 0], pitch: -6, aL: arm({ sw: 40, ab: 30, el: 70 }), aR: arm({ sw: -20, ab: 30, el: 40 }) })],
    [0.42, base({ hy: -0.02, fR: [0, 0.4, 0.42, 30], pitch: -16, spine: [-8, 0, 0], aL: arm({ sw: 30, ab: 50, el: 50 }), aR: arm({ sw: -30, ab: 45, el: 30 }) })],
    [0.6, base({ hy: -0.02, fR: [0, 0.3, 0.3, 20], pitch: -12, spine: [-6, 0, 0], aL: arm({ sw: 30, ab: 45, el: 50 }), aR: arm({ sw: -25, ab: 40, el: 30 }) })], [0.8, base({ fR: [0, 0.05, 0.05, 0] })], [1.0, base({})]]) },
  Throw: { dur: 1.0, at: (t) => KP(t, [[0, base({})], [0.35, base({ ...STANCE, yaw: -25, spine: [-10, -35, 0], aR: arm({ sw: 120, ab: 50, el: 100, tw: 50 }), aL: arm({ sw: 60, ab: 20, el: 30 }) })],
    [0.5, base({ ...STANCE, fL: [0.04, 0, 0.22, 0, 0], hy: -0.08, yaw: 20, spine: [22, 30, 0], aR: arm({ sw: 70, ab: 10, hz: 30, el: 10, tw: 0 }), aL: arm({ sw: -20, ab: 25, el: 40 }), gR: 0 })],
    [0.7, base({ ...STANCE, fL: [0.04, 0, 0.22, 0, 0], hy: -0.08, yaw: 20, spine: [20, 28, 0], aR: arm({ sw: 35, ab: 10, hz: 40, el: 20 }), aL: arm({ sw: -20, ab: 25, el: 40 }) })], [1.0, base({})]]) },
  // 舉盾（循環）：左手盾擋在身前、身體壓低側身
  Blocking: { dur: 2, at: (t) => ({ ...BLOCK, hy: BLOCK.hy + 0.004 * S(t * 3) }) },
  Block: { dur: 0.5, at: (t) => KP(t, [[0, base({})], [0.25, { ...BLOCK }], [0.5, { ...BLOCK }]]) },
  Block_Hit: { dur: 0.6, at: (t) => { const k = K(t, [[0, 0], [0.08, 1], [0.5, 0]]); return { ...BLOCK, hy: BLOCK.hy - 0.03 * k, spine: [BLOCK.spine[0] - 12 * k, BLOCK.spine[1], 0], head: [-8 * k, 0], hz: -0.05 * k }; } },
  // 翻滾（前／後）：縮成一團繞身體左右軸翻一圈；左右＝側向翻滾閃身
  Dodge_Forward: { dur: 0.8, at: (t) => rollAt(t, 1) },
  Dodge_Backward: { dur: 0.8, at: (t) => rollAt(t, -1) },
  Dodge_Left: { dur: 0.6, at: (t) => sideDodge(t, 1) },
  Dodge_Right: { dur: 0.6, at: (t) => sideDodge(t, -1) },
  // ---------- 受傷、死亡、情緒、互動 ----------
  Hit_A: { dur: 0.6, at: (t) => { const k = K(t, [[0, 0], [0.08, 1], [0.25, 0.7], [0.6, 0]]);
    return base({ hy: -0.04 * k, pitch: -6 * k, spine: [-14 * k, 10 * k, 4 * k], head: [-15 * k, 12 * k], aL: arm({ sw: 4 + 25 * k, ab: 9 + 25 * k, el: 14 + 30 * k }), aR: arm({ sw: 4 + 20 * k, ab: 9 + 30 * k, el: 14 + 20 * k }) }); } },
  Death_A: { dur: 1.6, at: (t) => deathAt(t) },
  Cheer: { dur: 1.6, at: (t) => { const p = S(t / 0.4 * PI) ** 2, u = K(t, [[0, 0], [0.25, 1], [1.35, 1], [1.6, 0]]);
    return base({ hy: (0.03 + 0.04 * p) * u - 0.02 * (1 - p) * u, spine: [-8 * u, 0, 0], head: [-15 * u, 0], aL: mixA(REST.aL, { sw: 150 + 15 * p, ab: 35, el: 25 - 20 * p, sh: 0 }, u), aR: mixA(REST.aR, { sw: 150 + 15 * p, ab: 35, el: 25 - 20 * p }, u), gL: 0.9, gR: 0.9 }); } },
  Interact: { dur: 1.2, at: (t) => KP(t, [[0, base({})], [0.4, base({ fL: [0, 0, 0.12, 0], hy: -0.04, spine: [18, 5, 0], head: [12, 0], aR: arm({ sw: 75, ab: 10, hz: 10, el: 25, gR: 0 }), gR: 0.2 })],
    [0.7, base({ fL: [0, 0, 0.12, 0], hy: -0.04, spine: [18, 5, 0], head: [12, 0], aR: arm({ sw: 72, ab: 10, hz: 15, el: 35, tw: 40 }), gR: 0.7 })], [1.2, base({})]]) },
  PickUp: { dur: 1.4, at: (t) => KP(t, [[0, base({})], [0.5, base({ fL: [0, 0, 0.1, 0], fR: [0, 0, -0.08, 0, 0, 0, 0], hy: -0.28, spine: [55, 0, 0], head: [-15, 0], aR: arm({ sw: 40, ab: 12, el: 10 }), aL: arm({ sw: 10, ab: 25, el: 30 }), gR: 0.1 })],
    [0.75, base({ fL: [0, 0, 0.1, 0], fR: [0, 0, -0.08, 0], hy: -0.28, spine: [55, 0, 0], head: [-15, 0], aR: arm({ sw: 35, ab: 12, el: 20 }), aL: arm({ sw: 10, ab: 25, el: 30 }), gR: 0.9 })],
    [1.1, base({ hy: -0.02, spine: [5, 0, 0], aR: arm({ sw: 40, ab: 10, hz: 20, el: 100 }), gR: 0.9 })], [1.4, base({})]]) },
  Use_Item: { dur: 1.6, at: (t) => KP(t, [[0, base({})], [0.45, base({ aR: arm({ sw: 60, ab: 10, hz: 45, el: 140, tw: 30 }), head: [-10, 0], gR: 0.8 })],
    [0.7, base({ aR: arm({ sw: 70, ab: 15, hz: 45, el: 150, tw: 40 }), spine: [-6, 0, 0], head: [-30, 0], gR: 0.8 })], [1.15, base({ aR: arm({ sw: 70, ab: 15, hz: 45, el: 150, tw: 40 }), spine: [-6, 0, 0], head: [-30, 0], gR: 0.8 })],
    [1.6, base({})]]) },
  // 坐在地上（循環）：兩膝屈起、手搭膝上
  Sit_Floor_Idle: { dur: 3, at: (t) => ({ hy: -0.5 + 0.003 * S(t * 2), fL: hip([0.06, -0.12, 0.32, 40]), fR: hip([-0.06, -0.12, 0.32, 40]), pitch: -5, spine: [14 + S(t * 2), 0, 0], head: [8, 8 * S(t * 0.6)],
    aL: arm({ sw: 45, ab: 15, el: 40 }), aR: arm({ sw: 45, ab: 15, el: 40 }) }) },
};
function HUMAN_SC_2H() { return { fL: [0.06, 0, 0.14, 0, 10], fR: [-0.06, 0, -0.12, 0, -20], hy: -0.06, yaw: -15, spine: [8, 10, 0], head: [-4, 12], aR: arm({ sw: 40, ab: 5, hz: 35, el: 75, tw: 30 }), aL: arm({ sw: 45, ab: 5, hz: 45, el: 85, tw: 40 }), gL: 0.8, gR: 0.8 }; }
function DUAL() { return { aR: arm({ sw: 35, ab: 25, el: 70, tw: 20 }), aL: arm({ sw: 35, ab: 25, el: 70, tw: 20 }) }; }
const BLOCK = { fL: [0.06, 0, 0.12, 0, 0], fR: [-0.06, 0, -0.12, 0, 0], hy: -0.08, yaw: -10, spine: [12, 10, 0], head: [6, 0],
  aL: arm({ sw: 75, ab: 30, hz: 40, el: 95, tw: 40 }), aR: arm({ sw: 30, ab: 25, el: 70, tw: 20 }) };
// 轉圈時腳：跟著身體轉（腳在世界的位置以身體為軸繞）→ 用髖相對的腳
function spinFeet(u, side) { return hip([0, -0.47, 0.02 * side, 0]); }
function rollAt(t, dir) {      // dir＝1 前滾、-1 後滾
  const u = K(t, [[0.12, 0], [0.62, 1]]), tuck = K(t, [[0, 0], [0.14, 1], [0.58, 1], [0.76, 0]]);
  const pitch = dir * 360 * u, low = K(t, [[0, 0], [0.12, 0.3], [0.37, 0.5], [0.62, 0.3], [0.8, 0]]);
  const feet = (s) => hip([0.05 * s, lerp(-0.47, -0.18, tuck), lerp(0.02, 0.18, tuck), 0]);
  return { hy: -low, pitch, spine: [45 * tuck, 0, 0], head: [30 * tuck, 0], fL: tuck > 0.02 ? feet(1) : F0(), fR: tuck > 0.02 ? feet(-1) : F0(),
    aL: arm({ sw: lerp(4, 80, tuck), ab: lerp(9, 20, tuck), el: lerp(14, 110, tuck) }), aR: arm({ sw: lerp(4, 80, tuck), ab: lerp(9, 20, tuck), el: lerp(14, 110, tuck) }) };
}
function sideDodge(t, m) {      // 往側邊跨跳閃身：蹲 → 側跳（身體壓低側傾）→ 落地
  const P = KP(t, [[0, base({})], [0.12, base({ hy: -0.1, roll: -m * 6 })],
    [0.3, base({ hx: m * 0.25, hy: 0.0, roll: m * 18, spine: [10, 0, m * 10], fL: [m * 0.25, m > 0 ? 0.05 : 0.12, 0, 0], fR: [m * 0.25, m > 0 ? 0.12 : 0.05, 0, 0], aL: arm({ sw: 30, ab: 50, el: 50 }), aR: arm({ sw: 30, ab: 50, el: 50 }) })],
    [0.45, base({ hx: m * 0.4, hy: -0.12, roll: m * 8, spine: [14, 0, m * 6], fL: [m * 0.4, 0, 0, 0], fR: [m * 0.4, 0, 0, 0], aL: arm({ sw: 25, ab: 35, el: 50 }), aR: arm({ sw: 25, ab: 35, el: 50 }) })],
    [0.6, base({ hx: m * 0.4, fL: [m * 0.4, 0, 0, 0], fR: [m * 0.4, 0, 0, 0] })]]);
  return P;
}
function deathAt(t) {      // 往後倒：膝軟 → 往後仰倒 → 平躺
  const u = K(t, [[0.15, 0], [0.95, 1]]), kn = K(t, [[0, 0], [0.4, 1]]);
  return { hy: -0.1 * kn - 0.52 * u, hz: -0.25 * u, pitch: -90 * u, spine: [-10 * u, 0, 0], head: [lerp(10, -20, u), 15 * u],
    fL: hip([0.08, lerp(-0.4, -0.12, u), lerp(0.12, 0.38, u), 20 * u]), fR: hip([-0.1, lerp(-0.42, -0.1, u), lerp(0.08, 0.36, u), 30 * u]),
    aL: arm({ sw: lerp(20, -30, u), ab: lerp(20, 70, u), el: lerp(30, 20, u) }), aR: arm({ sw: lerp(25, -20, u), ab: lerp(25, 60, u), el: lerp(30, 40, u) }), gL: 0.3, gR: 0.3 };
}
