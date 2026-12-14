// 沼蟒（蛇，沒有腳）動作產生器：骨架是 Meshy SmartRig 的 14 節鏈 Bone_000（頭）→ Bone_013 → … → Bone_002 → Bone_001（尾尖小骨），不走四足 Rig。
// 做法：每一格先擺一條「身體中線」（頭→尾的折線，y＝離開休息高度的抬升量），再沿線用各節骨長（弦長）取出 13 個關節點，
//       每節骨頭轉到「指向下一個關節」，翻滾（肚子朝向）沿身體從尾往頭傳遞、平躺的段落貼回世界上方；最後用蒙皮後的頂點把貼地的段落壓回地面（不穿地、不懸空）。
//   移動＝沿路徑走（follow-the-leader）：路徑由曲率積分而來（蛇行波＋轉彎），頭在路徑上前進，每個關節取「頭往回走弧長 s」的路徑點，所以整條身體走同一條路。
//   盤著／抬頭／出招＝「地上的一段（曲率曲線）＋前半身（從地面點 G 往前的仰角／偏角曲線）」兩部分接起來；招式之間用參數內插（曲率、仰角、長度），形狀不會亂折。
import * as THREE from 'three';
const V = THREE.Vector3, Q = THREE.Quaternion, D = Math.PI / 180, TAU = 2 * Math.PI, PI = Math.PI;
export const SCALE = 0.6;      // 模型單位 → 公尺：全長（沿骨鍊）約 9.0 公尺、身體最粗約 0.73 公尺（遊戲 PY.L＝8 公尺＋頭）
export const CHAIN = ['Bone_000', 'Bone_013', 'Bone_012', 'Bone_011', 'Bone_010', 'Bone_009', 'Bone_008', 'Bone_007', 'Bone_006', 'Bone_005', 'Bone_004', 'Bone_003', 'Bone_002'];
const NJ = CHAIN.length, NS = NJ - 1;      // 13 個關節、12 節（Bone_002→Bone_001 尾尖小骨保持綁定的相對角度）
const K = (t, keys) => { if (t <= keys[0][0]) return keys[0][1];
  for (let i = 1; i < keys.length; i++) if (t <= keys[i][0]) { const [a, va] = keys[i - 1], [b, vb] = keys[i]; const u = (t - a) / (b - a), s = u * u * (3 - 2 * u); return va + (vb - va) * s; }
  return keys[keys.length - 1][1]; };
const sm = (u) => { u = Math.max(0, Math.min(1, u)); return u * u * (3 - 2 * u); };
const lerp = (a, b, u) => a + (b - a) * u;
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
let RIG = null;      // 建好 Snake 之後：{ L: 各節長, H: 各關節休息高度, Ltot }

/* ---------------- 曲線工具 ---------------- */
// 平面路徑：heading θ（前進方向＝(sinθ, cosθ)），由曲率 κ(σ) 積分；σ＝0 時在 (x0,z0)、方向 th0
export function makePath(kap, s0, s1, x0 = 0, z0 = 0, th0 = 0, ds = 0.02) {
  const n0 = Math.round(-s0 / ds), n1 = Math.round(s1 / ds), N = n0 + n1 + 1, X = new Float64Array(N), Z = new Float64Array(N), TH = new Float64Array(N);
  X[n0] = x0; Z[n0] = z0; TH[n0] = th0;
  for (let i = n0 + 1; i < N; i++) { const s = (i - n0) * ds; TH[i] = TH[i - 1] + kap(s - ds / 2) * ds; const tm = (TH[i] + TH[i - 1]) / 2; X[i] = X[i - 1] + Math.sin(tm) * ds; Z[i] = Z[i - 1] + Math.cos(tm) * ds; }
  for (let i = n0 - 1; i >= 0; i--) { const s = (i - n0) * ds; TH[i] = TH[i + 1] - kap(s + ds / 2) * ds; const tm = (TH[i] + TH[i + 1]) / 2; X[i] = X[i + 1] - Math.sin(tm) * ds; Z[i] = Z[i + 1] - Math.cos(tm) * ds; }
  return { at(s) { let f = (s - s0) / ds; if (f <= 0) { const e = f * ds; return [X[0] + Math.sin(TH[0]) * e, Z[0] + Math.cos(TH[0]) * e, TH[0]]; }
    if (f >= N - 1) { const e = (f - N + 1) * ds; return [X[N - 1] + Math.sin(TH[N - 1]) * e, Z[N - 1] + Math.cos(TH[N - 1]) * e, TH[N - 1]]; }
    const i = Math.floor(f), u = f - i; return [lerp(X[i], X[i + 1], u), lerp(Z[i], Z[i + 1], u), lerp(TH[i], TH[i + 1], u)]; } };
}
// 5 個控制值（身體 0、¼、½、¾、1 的位置）平滑內插
const ctl = (c, f) => { f = clamp(f, 0, 1) * (c.length - 1); const i = Math.min(c.length - 2, Math.floor(f)), u = f - i, n = c.length;      // Catmull-Rom（斜率連續，彎度不會擠在控制點之間）
  const p0 = c[Math.max(0, i - 1)], p1 = c[i], p2 = c[i + 1], p3 = c[Math.min(n - 1, i + 2)];
  return 0.5 * (2 * p1 + (-p0 + p2) * u + (2 * p0 - 5 * p1 + 4 * p2 - p3) * u * u + (-p0 + 3 * p1 - 3 * p2 + p3) * u * u * u); };
// 地上的一段：從 G（x,z,θ）往身體後方（往尾）走，曲率 kap(s)（s＝離 G 的弧長）、抬升 lift(s)
function groundPts(G, kap, lift, len, ds = 0.05) {
  const pts = []; let x = G[0], z = G[1], th = G[2];
  for (let s = ds; s <= len + 1e-6; s += ds) { const th2 = th - kap(s - ds / 2) * ds, tm = (th + th2) / 2; x -= Math.sin(tm) * ds; z -= Math.cos(tm) * ds; th = th2; pts.push([x, lift ? lift(s) : 0, z]); }
  return pts;
}
// 前半身：從 G 往前（往頭），仰角 ph、偏角 ps（度，相對 G 的方向）、長 Lf、G 點抬升 y0
function frontPts(G, F, ds = 0.04) {
  const pts = [[G[0], F.y0 || 0, G[1]]]; let x = G[0], y = F.y0 || 0, z = G[1];
  const n = Math.max(2, Math.round(F.Lf / ds)), d = F.Lf / n;
  for (let i = 1; i <= n; i++) { const f = (i - 0.5) / n, ph = ctl(F.ph, f) * D, th = G[2] + ctl(F.ps, f) * D; x += Math.cos(ph) * Math.sin(th) * d; y += Math.sin(ph) * d; z += Math.cos(ph) * Math.cos(th) * d; pts.push([x, y, z]); }
  return pts;
}
// 姿勢參數：G＝[x,z,θ]、kap＝地上段曲率（陣列：s＝0,0.25,0.5…）、gl＝地上段抬升（陣列）、F＝前半身
const KDS = 0.25, KN = 48;      // 地上段曲率取樣：每 0.25 公尺一個，共 12 公尺
export const kapArr = (fn) => Array.from({ length: KN }, (_, i) => fn(i * KDS));
const kapFn = (A) => (s) => { const f = clamp(s / KDS, 0, KN - 1.001), i = Math.floor(f); return lerp(A[i], A[i + 1], f - i); };
export function stancePoly(P) {
  const R = RIG, front = frontPts(P.G, P.F), gl = P.gl ? kapFn(P.gl) : null;
  const gp = groundPts(P.G, kapFn(P.kap), gl, R.Ltot - P.F.Lf + 2.5);
  return front.reverse().concat(gp);
}
const mixArr = (a, b, u) => a.map((x, i) => lerp(x, b[i], u));
export const mixF = (A, B, u) => ({ Lf: lerp(A.Lf, B.Lf, u), y0: lerp(A.y0 || 0, B.y0 || 0, u), ph: mixArr(A.ph, B.ph, u), ps: mixArr(A.ps, B.ps, u) });
export const mixP = (A, B, u) => ({ G: mixArr(A.G, B.G, u), kap: mixArr(A.kap, B.kap, u), gl: (A.gl || B.gl) ? mixArr(A.gl || Z0(), B.gl || Z0(), u) : null, F: mixF(A.F, B.F, u), roll: (A.roll || B.roll) ? mixArr(A.roll || R0(), B.roll || R0(), u) : null });
const Z0 = () => new Array(KN).fill(0), R0 = () => new Array(NJ).fill(0);
// 沿折線（頭→尾，y＝抬升）用弦長取 13 個關節點；關節 y＝休息高度＋抬升
export function resample(poly) {
  const { L, H } = RIG, n = poly.length, J = [new V(poly[0][0], poly[0][1] + H[0], poly[0][2])], lift = [poly[0][1]];
  const pt = (tau, h) => { const i = Math.min(n - 2, Math.floor(tau)), f = tau - i, a = poly[i], b = poly[i + 1]; return new V(lerp(a[0], b[0], f), lerp(a[1], b[1], f) + h, lerp(a[2], b[2], f)); };
  let tau = 0;
  for (let k = 0; k < NS; k++) {
    const c = J[k], h = H[k + 1]; let j = Math.floor(tau) + 1;
    while (j < n && pt(j, h).distanceTo(c) < L[k]) j++;
    if (j >= n) { const a = J[k - 1] || J[k], d = c.clone().sub(a).normalize(); J.push(c.clone().add(d.multiplyScalar(L[k]))); lift.push(0); tau = n - 1; continue; }
    let lo = Math.max(tau, j - 1), hi = j; if (pt(lo, h).distanceTo(c) >= L[k]) lo = tau;
    for (let it = 0; it < 30; it++) { const m = (lo + hi) / 2; if (pt(m, h).distanceTo(c) < L[k]) lo = m; else hi = m; }
    tau = (lo + hi) / 2; const p = pt(tau, h); J.push(p); lift.push(p.y - h);
  }
  return { J, lift };
}
// 關節位置混合後重新拉回骨長（從頭往尾）
export function relen(J) { const { L } = RIG; for (let k = 0; k < NS; k++) { const d = J[k + 1].clone().sub(J[k]); const l = d.length() || 1e-6; J[k + 1] = J[k].clone().add(d.multiplyScalar(L[k] / l)); } return J; }

/* ---------------- 情境 ---------------- */
export const SNAKE_SC = {};
const lp = (o) => o;      // placeholder
export class Snake {
  constructor(root, mesh) {
    this.obj = root; this.mesh = mesh; this.B = {}; root.traverse(o => { if (o.isBone) this.B[o.name] = o; });
    this.bind = {}; for (const n in this.B) this.bind[n] = { q: this.B[n].quaternion.clone(), p: this.B[n].position.clone() };
    root.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(mesh); this.groundY = box.min.y;
    this.bJ = CHAIN.map(n => this.B[n].getWorldPosition(new V()));
    this.bQ = CHAIN.map(n => this.B[n].getWorldQuaternion(new Q()));
    this.L = []; for (let k = 0; k < NS; k++) this.L.push(this.bJ[k].distanceTo(this.bJ[k + 1]));
    this.H = this.bJ.map(p => p.y - this.groundY);
    this.Ltot = this.L.reduce((a, b) => a + b, 0);
    this.bF = []; for (let k = 0; k < NS; k++) { const d = this.bJ[k + 1].clone().sub(this.bJ[k]).normalize(); this.bF.push(this.basis(d, new V(0, 1, 0))); }
    // 蒙皮頂點取樣：每節（主導骨）一組，量最低點（穿地／懸空）
    const sk = mesh.skeleton, idx = CHAIN.map(n => sk.bones.findIndex(b => b.name === n)), Ji = mesh.geometry.attributes.skinIndex, Wi = mesh.geometry.attributes.skinWeight;
    this.vs = Array.from({ length: NS }, () => []);
    for (let i = 0; i < Ji.count; i++) { let bw = -1, bj = -1; for (let c = 0; c < 4; c++) { const w = Wi.getComponent(i, c); if (w > bw) { bw = w; bj = Ji.getComponent(i, c); } }
      const k = idx.indexOf(bj); if (k >= 0 && k < NS && i % 3 === 0) this.vs[k].push(i); }
    RIG = this; this.ready = true;
  }
  basis(d, up) { const u = up.clone().sub(d.clone().multiplyScalar(up.dot(d))); if (u.lengthSq() < 1e-8) u.set(0, 0, 1).sub(d.clone().multiplyScalar(d.z)); u.normalize();
    const x = new V().crossVectors(u, d).normalize(); return new Q().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, u, d)); }
  reset() { for (const n in this.B) { this.B[n].quaternion.copy(this.bind[n].q); this.B[n].position.copy(this.bind[n].p); } this.obj.updateMatrixWorld(true); }
  // J：13 個關節的世界座標；roll：每節繞身體軸翻滾（弧度，正＝往右翻）
  poseJ(J, roll) {
    this.reset();
    const d = [], u = [], Y = new V(0, 1, 0);
    for (let k = 0; k < NS; k++) d.push(J[k + 1].clone().sub(J[k]).normalize());
    for (let k = NS - 1; k >= 0; k--) {
      const w = Y.clone().sub(d[k].clone().multiplyScalar(d[k].y)); const wl = w.length();
      let tr; if (k === NS - 1) tr = wl > 1e-4 ? w.clone().normalize() : new V(0, 0, 1);
      else { tr = u[k + 1].clone().applyQuaternion(new Q().setFromUnitVectors(d[k + 1], d[k])); }
      const a = wl > 1e-4 ? clamp((0.8 - Math.abs(d[k].y)) / 0.3, 0, 1) : 0;
      let uk = a > 0 ? tr.clone().lerp(w.normalize(), a) : tr.clone(); uk.sub(d[k].clone().multiplyScalar(uk.dot(d[k]))).normalize(); u[k] = uk;
    }
    for (let k = 0; k < NS; k++) {
      let up = u[k]; if (roll && roll[k]) up = up.clone().applyAxisAngle(d[k], roll[k]);
      const qt = this.basis(d[k], up), dq = qt.multiply(this.bF[k].clone().invert()), wq = dq.multiply(this.bQ[k]);
      const b = this.B[CHAIN[k]], pq = b.parent.getWorldQuaternion(new Q()).invert();
      b.quaternion.copy(pq.multiply(wq));
      if (k === 0) b.position.copy(J[0].clone().applyMatrix4(b.parent.matrixWorld.clone().invert()));
      b.updateMatrixWorld(true);
    }
  }
  // 每節最低的蒙皮頂點高度（世界）
  segMin() { const m = this.mesh, v = new V(), out = []; m.updateMatrixWorld(true);
    for (let k = 0; k < NS; k++) { let mn = 1e9; for (const i of this.vs[k]) { m.getVertexPosition(i, v); v.applyMatrix4(m.matrixWorld); if (v.y < mn) mn = v.y; } out.push(mn - this.groundY); }
    return out; }
  // 貼地修正：抬升≈0 的關節＝貼地（最低點拉到地面），其他只保證不穿地；做 3 輪
  ground(J, lift, roll, gmode) {
    for (let it = 0; it < (roll ? 6 : 3); it++) {
      this.poseJ(J, roll); const mn = this.segMin(), dy = new Array(NJ).fill(0);
      for (let k = 0; k < NJ; k++) { const e = [mn[k - 1], mn[k]].filter(x => x !== undefined); const lo = Math.min(...e), av = e.reduce((a, b) => a + b, 0) / e.length;
        const g = lift[k] < 0.04 && gmode !== 'none'; const want = k === 0 ? 0.02 : 0.005;
        if (g) dy[k] = want - (k === 0 ? lo : av); else if (lo < 0.005) dy[k] = 0.005 - lo; }
      for (let k = 0; k < NJ; k++) J[k].y += dy[k] * 0.9;
      relenKeep(J, this.L);
    }
    return J;
  }
  frame(SC, t) { const P = SC.at(t, this); return this.finish(P, t, SC); }
  finish(P, t, SC) {
    let J, lift;
    if (P.J) { J = P.J.map(p => p.clone()); lift = P.lift || new Array(NJ).fill(1); }
    else { const r = resample(P.poly); J = r.J; lift = r.lift; }
    if (!SC.noGround) this.ground(J, lift, P.roll, SC.gmode);
    return { ...P, poly: undefined, J: J.map(p => p.toArray()), lift: lift.map(x => +x.toFixed(3)), t, x: P.x || 0, z: P.z || 0, psi: P.psi || 0, cx: P.cx, cz: P.cz, cpsi: P.cpsi };
  }
  run(SC) {
    const fps = 30, n = Math.round(SC.dur * fps), fr = [];
    for (let i = 0; i <= n; i++) fr.push(this.frame(SC, i / fps));
    // 鏡頭：跟著身體中心（前後 ±12 格平均），朝向固定在情境指定（或第一格參考方向）
    const cen = fr.map(f => { let x = 0, z = 0; f.J.forEach(p => { x += p[0]; z += p[2]; }); return [x / NJ, z / NJ]; });
    fr.forEach((f, i) => { if (f.cx === undefined) { let x = 0, z = 0, c = 0; for (let j = Math.max(0, i - 12); j <= Math.min(fr.length - 1, i + 12); j++) { x += cen[j][0]; z += cen[j][1]; c++; }
        f.cx = SC.camFix ? SC.camFix[0] : x / c; f.cz = SC.camFix ? SC.camFix[1] : z / c; if (SC.camFwd) { const ps = SC.camPsi !== undefined ? SC.camPsi : fr[0].psi; f.cx += Math.sin(ps) * SC.camFwd; f.cz += Math.cos(ps) * SC.camFwd; } }
      if (f.cpsi === undefined) f.cpsi = SC.camPsi !== undefined ? SC.camPsi : fr[0].psi; });
    return fr;
  }
  poseFrame(fr) { this.poseJ(fr.J.map(a => new V(a[0], a[1] - (fr.sink || 0), a[2])), fr.roll); }      // sink：只給影片（水坑裡沉下去），不烤進片段
  measure(fr) {
    const J = fr.J.map(a => new V(...a)); this.poseJ(J, fr.roll);
    let adj = 0, adjK = -1; for (let k = 0; k < NS - 1; k++) { const a = J[k + 1].clone().sub(J[k]).normalize(), b = J[k + 2].clone().sub(J[k + 1]).normalize(); const g = Math.acos(clamp(a.dot(b), -1, 1)) / D; if (g > adj) { adj = g; adjK = k + 1; } }
    // 彎折：每節相對上一節的旋轉，和「直直平躺」時比差多少（扣掉骨架本身關節高低不齊的基準）
    const loc = CHAIN.slice(0, NS).map(n => this.B[n].quaternion.clone());
    if (!this.refLoc) { const save = J.map(p => p.clone()), roll = fr.roll; const poly = []; for (let s = 0; s < 12; s += 0.05) poly.push([0, 0, 4 - s]);
      const r = resample(poly); this.ground(r.J, r.lift, null); this.poseJ(r.J, null); this.refLoc = CHAIN.slice(0, NS).map(n => this.B[n].quaternion.clone()); this.poseJ(save, roll); }
    let bend = 0, bendK = -1; for (let k = 1; k < NS; k++) { const g = 2 * Math.acos(Math.min(1, Math.abs(loc[k].dot(this.refLoc[k])))) / D; if (g > bend) { bend = g; bendK = k; } }
    const q = CHAIN.slice(0, NS).map(n => this.B[n].getWorldQuaternion(new Q()).toArray().map(x => +x.toFixed(5)));
    const mn = this.segMin();
    return { t: fr.t, adj: +adj.toFixed(2), adjK, bend: +bend.toFixed(2), bendK, q, lift: fr.lift, mn: mn.map(x => +x.toFixed(4)), J: fr.J.map(p => p.map(x => +x.toFixed(3))) };
  }
  // 烤成遊戲片段：關節位置換到「參考點」座標（x,z,psi：遊戲裡怪物的位置與朝向）→ 擺姿勢 → 記每根骨的 local 旋轉＋Bone_000 位置
  bake(frames, name, fps = 30) {
    const names = Object.keys(this.B), times = [], tr = {}; for (const n of names) tr[n] = { q: [], p: [] };
    frames.forEach((fr, i) => { const c = Math.cos(-fr.psi), s = Math.sin(-fr.psi);
      const J = fr.J.map(([x, y, z]) => { const dx = x - fr.x, dz = z - fr.z; return new V(dx * c + dz * s, y, -dx * s + dz * c); });
      this.poseJ(J, fr.roll); times.push(i / fps);
      for (const n of names) { tr[n].q.push(...this.B[n].quaternion.toArray()); tr[n].p.push(...this.B[n].position.toArray()); } });
    const kt = []; for (const n of names) { kt.push(new THREE.QuaternionKeyframeTrack(n + '.quaternion', times, tr[n].q)); if (n === CHAIN[0]) kt.push(new THREE.VectorKeyframeTrack(n + '.position', times, tr[n].p)); }
    return new THREE.AnimationClip(name, (frames.length - 1) / fps, kt);
  }
}
function relenKeep(J, L) { for (let k = 0; k < NS; k++) { const d = J[k + 1].clone().sub(J[k]); const l = d.length() || 1e-6; J[k + 1] = J[k].clone().add(d.multiplyScalar(L[k] / l)); } }

/* ---------------- 情境定義 ---------------- */
// 測試：直直躺在地上
SNAKE_SC.line = { dur: 1, at: (t) => { const poly = []; for (let s = 0; s < 12; s += 0.05) poly.push([0, 0, 4 - s]); return { poly, label: '直線' }; } };

/* ---- 移動：沿路徑走 ---- */
// 路徑曲率＝轉彎（kb）＋蛇行波（振幅 Ak，轉彎越急波越小）；σ＝路徑弧長
function locoPath(o) {
  const kb = o.kb || (() => 0), pk = o.kbPeak || 1;
  const wave = (s) => o.Ak * (1 - (o.damp || 0) * Math.min(1, Math.abs(kb(s)) / pk)) * Math.cos(TAU * s / o.lam);
  return { P: makePath((s) => kb(s) + wave(s), -16, o.len + 14), B: makePath(kb, -16, o.len + 14) };
}
const HEADLIFT = (s) => 0.07 * (1 - sm(s / 1.8));      // 爬行時頭頸微抬（頭關節抬 10 公分，1.8 公尺內回到貼地）
function locoPoly(path, sh, lift) { const poly = [], L = RIG.Ltot + 2; for (let s = 0; s <= L; s += 0.05) { const [x, z] = path.at(sh - s); poly.push([x, lift(s), z]); } return poly; }
// 直線蛇行（循環）：v＝參考點速度（遊戲的移動速度），lam＝波長（沿身體弧長），Ak＝曲率振幅
function crawlSC(o) {
  let C = null; const get = () => { if (C) return C; const pp = locoPath({ ...o, len: 40 }); const [x1, z1] = pp.P.at(o.lam), [x0, z0] = pp.P.at(0);
    let mx = 0; for (let i = 0; i < 100; i++) mx += pp.P.at(o.lam * i / 100)[0] / 100;
    const lamZ = z1 - z0, T = lamZ / o.v; return (C = { ...pp, lamZ, T, mx }); };
  return { get dur() { return get().T * (o.loops || 1); }, loop: true, camFwd: o.camFwd, at(t) { const c = get(), u = t / c.T, sh = 6 + o.lam * u;      // 頭在 σ＝6 起步
      const ex = o.extra ? o.extra(t, c) : {}; const lift = ex.lift || HEADLIFT;
      return { poly: locoPoly(c.P, sh, lift), x: c.mx, z: c.P.at(6)[1] + c.lamZ * u - 3.7, psi: 0, label: o.label, ...ex }; } };
}
SNAKE_SC.crawl = crawlSC({ camFwd: 1.2, v: 3.6, lam: 5.6, Ak: 0.65, loops: 2, label: '快爬（蛇行）' });
// 慢爬：波長拉長、擺幅小；加一道很淺的「肚皮起伏」往後傳（直線蠕動的味道）
SNAKE_SC.crawlSlow = crawlSC({ camFwd: 1.2, v: 1.5, lam: 6.4, Ak: 0.34, loops: 1, label: '慢爬',
  extra: (t, c) => ({ lift: (s) => HEADLIFT(s) + 0.025 * Math.max(0, Math.sin(TAU * (s / 1.6 - t / (c.T / 2)))) * sm((s - 1.5) / 1.0) * (1 - sm((s - 7.5) / 1.0)) }) });

/* ---- 盤著／抬頭：地上一圈＋前半身 ---- */
const RING = kapArr((s) => 1 / (1.5 + 0.08 * s) + 0.3 * sm((s - 4.6) / 1.4));      // 往尾巴方向一圈往外擴（半徑 1.5→2.0 公尺），尾尖再往內勾
const G0 = [0, -0.5, 0];
export const FP = {
  rest: { Lf: 2.9, y0: 0, ph: [0, 4, 4, 2, -2], ps: [0, 24, 50, 76, 100] },      // 盤著：前半身也貼地、往圈內繞，頭擱在自己身上（貼地修正會抬起來）
  alert: { Lf: 2.9, y0: 0, ph: [0, 40, 58, 22, -8], ps: [0, 16, 0, -14, -4] },     // 警戒：前半身抬起成 S，頭關節約 1.75 公尺高、平視
};
const stance = (F, extra = {}) => ({ G: G0.slice(), kap: RING.slice(), F, ...extra });
const REF = { x: 1.35, z: -0.5 };      // 盤著時的參考點（遊戲裡怪物的位置）：大約在整條蛇的中心
const sPose = (P, ex = {}) => ({ poly: stancePoly(P), roll: P.roll, x: REF.x, z: REF.z, psi: 0, ...ex });
SNAKE_SC.idle = { dur: 4, loop: true, at: (t) => { const b = Math.sin(TAU * t / 4); const F = { ...FP.rest, ph: FP.rest.ph.map((x, i) => x + (i >= 3 ? 3 * b : 0)), ps: FP.rest.ps.map((x, i) => x + (i >= 3 ? 4 * Math.sin(TAU * t / 4 + 1) : 0)) };
  return sPose(stance(F), { label: '盤著待機' }); } };
SNAKE_SC.alert = { dur: 4, loop: true, camFwd: 0.8, at: (t) => { const look = K(t, [[0.3, 0], [0.9, 30], [1.6, 30], [2.4, -30], [3.2, -30], [3.8, 0]]), br = 0.03 * Math.sin(TAU * t / 2);
  const F = { ...FP.alert, ph: FP.alert.ph.map((x, i) => x + (i === 2 ? 3 * Math.sin(TAU * t / 2) : 0)), ps: FP.alert.ps.map((x, i) => x + look * [0, 0.15, 0.45, 0.8, 1][i]) };
  return sPose(stance(F), { label: '警戒' }); } };

/* ---- 共用：沿一條 3D 線（尾→頭）走，頭在弧長 sH ---- */
function arcLine(pts) { const A = [0]; for (let i = 1; i < pts.length; i++) A.push(A[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1], pts[i][2] - pts[i - 1][2])); return { pts, A, len: A[A.length - 1] }; }
function lineAt(Lp, s) { const { pts, A } = Lp, n = pts.length;
  if (s <= 0) { const d = [pts[1][0] - pts[0][0], pts[1][1] - pts[0][1], pts[1][2] - pts[0][2]], l = Math.hypot(...d) || 1; return [pts[0][0] + d[0] / l * s, pts[0][1], pts[0][2] + d[2] / l * s]; }
  if (s >= A[n - 1]) return pts[n - 1].slice();
  let lo = 0, hi = n - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (A[m] <= s) lo = m; else hi = m; }
  const u = (s - A[lo]) / (A[hi] - A[lo] || 1); return [0, 1, 2].map(c => lerp(pts[lo][c], pts[hi][c], u)); }
function trailPoly(Lp, sH) { const poly = []; for (let s = 0; s <= RIG.Ltot + 2; s += 0.04) poly.push(lineAt(Lp, sH - s)); return poly; }
const bez = (P0, P1, P2, P3, n) => { const o = []; for (let i = 1; i <= n; i++) { const u = i / n, a = (1 - u) ** 3, b = 3 * u * (1 - u) ** 2, c = 3 * u * u * (1 - u), d = u ** 3; o.push([0, 1, 2].map(k => a * P0[k] + b * P1[k] + c * P2[k] + d * P3[k])); } return o; };
const frontHead = (F) => { const p = frontPts(G0, F); return p[p.length - 1]; };
// 撲擊時前半身拉直往前（tail 不動，從盤圈抽出身體）：找出讓頭往前 dash 公尺的前半身長度
const lungeF = (Lf) => ({ Lf, y0: 0, ph: [0, 5, 2, 0, -3], ps: [0, 0, 0, 0, 0] });      // 撲出去：前半身幾乎水平、貼低
function lungeLf(dash) { const z0 = frontHead(FP.alert)[2] + dash; let lo = 2, hi = 8.5; for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (frontHead(lungeF(m))[2] < z0) lo = m; else hi = m; } return (lo + hi) / 2; }
const stanceAt = (F, dz, ex = {}) => ({ G: [G0[0], G0[1] + dz, G0[2]], kap: RING.slice(), F, ...ex });

/* ---- 伏擊起身（水坑）：沉著只露眼睛與一段背 → 0.6 秒抬起前半身成 S 形警戒 ---- */
FP.sub = { Lf: 2.9, y0: 0, ph: [0, 0, 0, 0, -2], ps: [0, 16, 0, -14, -4] };
SNAKE_SC.rise = { camFwd: 0.8, dur: 3.0, pit: true, at: (t) => { const u = sm((t - 1.0) / 0.6), F = mixF(FP.sub, FP.alert, u);
  const ov = Math.sin(PI * clamp((t - 1.45) / 0.5, 0, 1)) * 0.6;      // 起身後的一點過衝
  F.ph = F.ph.map((x, i) => x + ov * [0, 6, 4, -4, -4][i]);
  return sPose(stance(F), { sink: 0.5 - 0.22 * sm((t - 0.95) / 0.55), label: t < 1.0 ? '伏擊（沉在坑裡）' : t < 1.6 ? '起身' : '警戒' }); } };

/* ---- 噴毒 0.95／0.6／0.8：往後仰、脖子拉成 S → 頭往前下方一甩（噴）→ 回到警戒 ---- */
FP.spitW = { Lf: 2.9, y0: 0, ph: [0, 42, 66, 40, 12], ps: [0, 16, 0, -14, -4] };      // 往後仰：S 更彎、頭抬高往後
FP.spitS = { Lf: 2.9, y0: 0, ph: [0, 34, 40, 6, -24], ps: [0, 16, 2, -12, -4] };      // 甩頭：頭往前下方送
SNAKE_SC.spit = { camFwd: 0.8, dur: 2.35, at: (t) => { let F, lb;
  if (t < 0.95) { F = mixF(FP.alert, FP.spitW, sm(t / 0.95)); lb = '噴毒・預備'; }
  else if (t < 1.55) { const p = t - 0.95; F = mixF(FP.spitW, FP.spitS, 1 - (1 - clamp(p / 0.14, 0, 1)) ** 3); F.ph = F.ph.map((x, i) => x + (i >= 3 ? -3 * Math.sin(PI * clamp((p - 0.14) / 0.3, 0, 1)) : 0)); lb = '噴毒・出招'; }
  else { F = mixF(FP.spitS, FP.alert, sm((t - 1.55) / 0.8)); lb = '噴毒・收招'; }
  return sPose(stance(F), { label: lb }); } };

/* ---- 咬 0.6／0.26（撲 3.0）／0.6 ---- */
FP.biteW = { Lf: 2.9, y0: 0, ph: [0, 42, 62, 34, -6], ps: [0, 26, -4, -26, -8] };      // 頭頸往後收成橫向 S
function strikeSC(o) {
  let LF = null; const lf = () => LF || (LF = lungeLf(o.dash));
  return { camFwd: 0.6, dur: o.wind + o.strike + o.recover, at: (t) => { const W = o.wind, S = o.strike, Lu = lungeF(lf()), hz = frontHead(FP.alert)[2] + o.dash;
    const tg = [G0[0], 0, G0[1] + hz + 0.75]; let P, ref = 0, lb;
    if (t < W) { P = stance(mixF(FP.alert, o.windF, sm(t / W))); lb = o.name + '・預備'; }
    else if (t < W + S) { const p = (t - W) / S, e = 1 - (1 - p) ** 1.6; P = stance(mixF(o.windF, Lu, e)); ref = o.dash * e; lb = o.name + '・出招'; }
    else { const r = (t - W - S) / o.recover; P = mixP(stance(Lu), stanceAt(FP.alert, o.dash), sm(r)); ref = o.dash; lb = o.name + '・收招'; }
    return sPose(P, { z: REF.z + ref, tg, label: lb }); } };
}
SNAKE_SC.bite = strikeSC({ name: '咬', wind: 0.6, strike: 0.26, recover: 0.6, dash: 3.0, windF: FP.biteW });

/* ---- 撲纏 0.9／0.34（撲 4.6）／0.9：撲出去從目標左側擦過，頭繞過目標、身體跟著同一條路纏成一圈往上，頭停在目標面前 ---- */
FP.coilW = { Lf: 2.9, y0: 0, ph: [0, 44, 66, 38, -4], ps: [0, 30, -4, -30, -10] };
const CR = { R: 1.25, turns: 0.95 };      // 圈的半徑受骨節長度限制（每節 0.65～0.84 公尺）：再小，每個關節就要折超過 40°
function coilLine(R, tw = 0, sq = 0) {      // 尾→頭的整條路：撲出去那一刻的身體（盤圈＋拉直的前半身）→ 繞目標的螺旋 → 抬頭對著目標
  const Lu = lungeF(lungeLf(4.6)), base = stancePoly(stance(Lu)).reverse(), H = base[base.length - 1];
  const T = [H[0] + R, H[2]], A = CR.turns * TAU, pts = base.slice(0, -1), y0 = H[1];
  for (let a = 0; a <= A + 1e-6; a += 0.06) { const aa = -PI / 2 + a + tw * Math.sin(a), y = lerp(y0, 0.05, sm(a / 2.2)) + 0.95 * sm((a - 1.6) / (A - 1.6)); pts.push([T[0] + Math.sin(aa) * R, y, T[1] + Math.cos(aa) * R]); }
  // 頭：沿圈再往前繞約 60°、往內收、抬高，最後低頭朝向目標（從肩膀上方看著他）
  const E = pts[pts.length - 1], aE = -PI / 2 + A, tan = [Math.cos(aE), 0.2, -Math.sin(aE)], aH = aE + 0.85, rH = R * 0.97;
  const hp = [T[0] + Math.sin(aH) * rH, 1.05 - 0.1 * sq, T[1] + Math.cos(aH) * rH], tH = [Math.cos(aH), 0, -Math.sin(aH)], inw = [-Math.sin(aH), 0, -Math.cos(aH)];
  const fd = [0, 1, 2].map(i => tH[i] * 0.95 + inw[i] * 0.22 + (i === 1 ? -0.22 : 0)), fl = Math.hypot(...fd); fd.forEach((x, i) => fd[i] = x / fl);
  pts.push(...bez(E, E.map((x, i) => x + tan[i] * 0.6), hp.map((x, i) => x - fd[i] * 0.55), hp, 30));
  return { Lp: arcLine(pts), sLunge: arcLine(base).len, T };
}
SNAKE_SC.coil = { dur: 2.14, at: (t) => { const W = 0.9, S = 0.34, Lu = lungeF(lungeLf(4.6)); let P, ref = 0, lb;
  const C = coilLine(CR.R), tg = [C.T[0], 0, C.T[1]];
  if (t < W) return sPose(stance(mixF(FP.alert, FP.coilW, sm(t / W))), { tg, label: '撲纏・預備' });
  if (t < W + S) { const p = (t - W) / S, e = 1 - (1 - p) ** 1.6; return sPose(stance(mixF(FP.coilW, Lu, e)), { z: REF.z + 4.6 * e, tg, label: '撲纏・出招' }); }
  const r = clamp((t - W - S) / 0.9, 0, 1), e = 1 - (1 - r) ** 1.3;
  return { poly: trailPoly(C.Lp, lerp(C.sLunge, C.Lp.len, e)), x: REF.x, z: REF.z + 4.6, psi: 0, tg, label: '撲纏・纏上去' }; } };
// 纏住扭絞（循環 2 秒）：圈一收一放（勒緊），頭盯著目標微微晃
SNAKE_SC.crush = { dur: 2.0, loop: true, at: (t) => { const sq = 0.5 - 0.5 * Math.cos(TAU * t / 2.0), C = coilLine(CR.R - 0.12 * sq, 0.05 * sq, sq);
  return { poly: trailPoly(C.Lp, C.Lp.len), x: REF.x, z: REF.z + 4.6, psi: 0, tg: [C.T[0], 0, C.T[1]], label: sq > 0.5 ? '扭絞（勒緊）' : '扭絞' }; } };

/* ---- 尾掃 0.8／0.5／0.7：尾巴從盤圈鬆開、往右前方勾起 → 一道彎由身體根部往尾尖傳過去，尾巴離地從右邊經過後方甩到左邊 → 慢慢收回盤圈 ---- */
const LG = () => RIG.Ltot - FP.alert.Lf;
const sweepK = (side, s) => side * 0.5 * sm((s - 0.3) / 0.8);      // C 形：曲率 ±0.5（半徑 2 公尺），根部 0.3～1.1 公尺漸入
SNAKE_SC.sweep = { camFwd: 0.8, dur: 2.0, at: (t) => { const W = 0.8, S = 0.5; let kap, gl, F = FP.alert, lb;
  if (t < W) { const u = sm(t / W); kap = mixArr(RING, kapArr(s => sweepK(1, s)), u); gl = kapArr(s => 0.12 * u * sm((s - 2.5) / 2)); lb = '尾掃・預備';
    F = { ...FP.alert, ps: FP.alert.ps.map((x, i) => x - 10 * u * [0, 0.3, 0.6, 1, 1][i]) }; }
  else if (t < W + S) { const p = (t - W) / S, fr = lerp(-1.0, LG() + 1.2, p);      // 翻面的波前（從根部往尾尖）
    kap = kapArr(s => lerp(sweepK(-1, s), sweepK(1, s), sm((s - fr) / 1.4 + 0.5))); gl = kapArr(s => (0.12 + 0.3 * Math.sin(PI * p)) * sm((s - 1.6) / 2.2)); lb = '尾掃・出招';
    F = { ...FP.alert, ps: FP.alert.ps.map((x, i) => x + lerp(-10, 12, sm(p)) * [0, 0.3, 0.6, 1, 1][i]) }; }
  else { const r = sm((t - W - S) / 0.7); kap = mixArr(kapArr(s => sweepK(-1, s)), RING, r); gl = kapArr(s => 0.12 * (1 - r) * sm((s - 1.6) / 2.2)); lb = '尾掃・收招';
    F = { ...FP.alert, ps: FP.alert.ps.map((x, i) => x + 12 * (1 - r) * [0, 0.3, 0.6, 1, 1][i]) }; }
  return sPose({ G: G0.slice(), kap, gl, F }, { label: lb }); } };

/* ---- 被打：輕（0.6 秒）頭頸往後一縮、偏一下；重（1.4 秒）前半身被打得往後仰又往旁邊垮、身體一陣扭，再撐回警戒 ---- */
SNAKE_SC.hit1 = { camFwd: 0.8, dur: 0.6, at: (t) => { const u = K(t, [[0, 0], [0.07, 1], [0.5, 0]]);
  const F = { ...FP.alert, ph: FP.alert.ph.map((x, i) => x + u * [0, 2, 9, 14, 18][i]), ps: FP.alert.ps.map((x, i) => x + u * [0, 4, 8, 10, 12][i]) };
  return sPose({ G: G0.slice(), kap: RING.map((k, i) => k + 0.08 * u * Math.sin(i * KDS * 1.6)), F }, { label: '被打（輕）' }); } };
SNAKE_SC.hitHeavy = { camFwd: 0.8, dur: 1.4, at: (t) => { const u = K(t, [[0, 0], [0.09, 1], [0.35, 0.85], [1.25, 0]]), sl = K(t, [[0.05, 0], [0.3, 1], [0.6, 1], [1.3, 0]]);
  const F = { ...FP.alert, ph: FP.alert.ph.map((x, i) => x + u * [0, 2, 12, 18, 22][i] - sl * [0, 20, 26, 12, 0][i]), ps: FP.alert.ps.map((x, i) => x + sl * [0, 16, 28, 32, 28][i]) };
  const wv = K(t, [[0.05, 0], [0.25, 1], [1.2, 0]]);
  return sPose({ G: G0.slice(), kap: RING.map((k, i) => k + 0.22 * wv * Math.sin(i * KDS * 1.5 - t * 9)), F }, { label: '被打（重）' }); } };

/* ---- 倒地 3.2 秒：被打仰起 → 前半身往旁邊垮到地上、全身扭動 → 由頭往尾翻成肚子朝上、攤平成鬆鬆的 S ---- */
FP.dead = { Lf: 2.9, y0: 0, ph: [0, 0, 0, 0, 0], ps: [0, 18, 36, 48, 54] };
SNAKE_SC.death = { camFwd: 0.8, dur: 3.2, at: (t) => { const up = K(t, [[0, 0], [0.12, 1], [0.45, 0.6], [0.9, 0]]), fall = sm((t - 0.25) / 0.75);
  let F = mixF(FP.alert, FP.dead, fall); F.ph = F.ph.map((x, i) => x + up * [0, 8, 14, 16, 18][i]);
  const flat = sm((t - 0.6) / 1.8), wr = K(t, [[0.3, 0], [0.7, 1], [1.6, 0.7], [2.5, 0]]);
  const kap = RING.map((k, i) => lerp(k, 0.34 * Math.sin(i * KDS * 1.2 + 0.6), flat) + 0.25 * wr * Math.sin(i * KDS * 1.7 - t * 7));
  const roll = Array.from({ length: NJ }, (_, k) => 160 * D * sm((t - 1.0 - 0.035 * k) / 1.1));
  const lb = t < 0.45 ? '倒地（中招）' : t < 1.6 ? '倒地（垮下、扭動）' : '倒地（翻肚）';
  return sPose({ G: G0.slice(), kap, F, roll }, { label: lb }); } };

/* ---- 轉彎（往左 90°）與原地掉頭（180°）：路徑曲率加一個轉彎包，轉越急蛇行波越小；參考點走「不含波」的路 ---- */
function turnSC(o) {
  let C = null; const get = () => C || (C = locoPath({ v: o.v, lam: o.lam, Ak: o.Ak, damp: o.damp, len: o.v * o.dur + 10, kbPeak: 2 * o.ang / o.W,
    kb: (s) => (s > o.s0 && s < o.s0 + o.W) ? o.ang / o.W * (1 - Math.cos(TAU * (s - o.s0) / o.W)) : 0 }));
  return { dur: o.dur, at: (t) => { const c = get(), sh = o.v * t, [x, z, th] = c.B.at(sh - 3.7); return { poly: locoPoly(c.P, sh, HEADLIFT), x, z, psi: th, label: o.label }; } };
}
SNAKE_SC.turnL = turnSC({ v: 3.0, lam: 5.6, Ak: 0.55, damp: 0.7, ang: PI / 2, s0: 3.5, W: 6.5, dur: 5.0, label: '轉彎（往左 90°）' });
SNAKE_SC.uturn = turnSC({ v: 2.6, lam: 5.6, Ak: 0.4, damp: 1.0, ang: PI, s0: 2.5, W: 8.5, dur: 6.5, label: '原地掉頭（180°）' });
