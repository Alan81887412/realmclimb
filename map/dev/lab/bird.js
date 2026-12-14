// 灰翎鷺（鳥類兩足＋翅膀）動作產生器：骨架是 Meshy SmartRig 的 Bone_xxx，不走四足 Rig。
// 做法：每格給一組參數（身體高度/俯仰、頸 S 彎、翅膀收合/拍動、兩腳踝目標），pose() 由綁定姿勢出發，用世界軸旋轉疊上去；腳用兩骨解（踝往後彎＝鳥的「反膝」）。
import * as THREE from 'three';
const V = THREE.Vector3, Q = THREE.Quaternion, D = Math.PI / 180;
const X = new V(1, 0, 0), Y = new V(0, 1, 0), Z = new V(0, 0, 1);
export const NAMES = {
  pelvis: 'Bone_000', hip: 'Bone_001', spine: ['Bone_004', 'Bone_003', 'Bone_002'],
  neck: ['Bone_021', 'Bone_020', 'Bone_019', 'Bone_018', 'Bone_017', 'Bone_016'], beak: 'Bone_066', crest: 'Bone_063',
  wingR: ['Bone_025', 'Bone_024', 'Bone_023', 'Bone_022'], wingL: ['Bone_029', 'Bone_028', 'Bone_027', 'Bone_026'],
  tail: ['Bone_007', 'Bone_006', 'Bone_005'], legL: ['Bone_011', 'Bone_010', 'Bone_009', 'Bone_008'], legR: ['Bone_015', 'Bone_014', 'Bone_013', 'Bone_012'],
};
const K = (t, keys) => { if (t <= keys[0][0]) return keys[0][1];
  for (let i = 1; i < keys.length; i++) if (t <= keys[i][0]) { const [a, va] = keys[i - 1], [b, vb] = keys[i]; const u = (t - a) / (b - a), s = u * u * (3 - 2 * u); return va + (vb - va) * s; }
  return keys[keys.length - 1][1]; };
const sm = (u) => { u = Math.max(0, Math.min(1, u)); return u * u * (3 - 2 * u); };
const lerp = (a, b, u) => a + (b - a) * u;
const mixW = (A, B, u) => ({ sh: A.sh.map((x, i) => lerp(x, B.sh[i], u)), el: A.el.map((x, i) => lerp(x, B.el[i], u)), wr: A.wr.map((x, i) => lerp(x, B.wr[i], u)) });
export const WING = {
  fold: { sh: [-35, -75, 0], el: [0, 150, 0], wr: [0, -150, 0] },      // 站立收翅：貼在身體兩側、初級飛羽往後
  open: { sh: [5, 0, 0], el: [0, 0, 0], wr: [0, 0, 0] },              // 張開（滑翔）
  up: { sh: [55, 15, 0], el: [0, 25, 0], wr: [0, -35, 0] },          // 上拍頂點：翅膀往上、腕微收
  down: { sh: [-45, -5, 0], el: [0, 0, 0], wr: [0, 0, 0] },          // 下拍底點：整片往下壓
  flare: { sh: [35, -35, 0], el: [0, -10, 0], wr: [0, 10, 0] },       // 降落煞車：翅膀往前上方撐開
};
// 拍翅：ph 0→1 一次（0 上→0.45 下→1 上），下拍快、上拍慢
function flap(ph, amp = 1) { const p = ((ph % 1) + 1) % 1; const u = p < 0.45 ? sm(p / 0.45) : 1 - sm((p - 0.45) / 0.55);
  const W = mixW(WING.up, WING.down, u); return amp === 1 ? W : mixW(WING.open, W, amp); }
// 走路：鷺慢慢走、腳抬高、擺盪時腳趾收起；頭頸跟步伐前後送
const WALK = { T: 1.3, duty: 0.62, lift: 0.13, v: 0.42 };
function walkLegs(t, v, G = WALK) {
  const S = v * G.duty * G.T, o = {};
  for (const [s, off] of [['L', 0], ['R', 0.5]]) { const ph = ((t / G.T + off) % 1 + 1) % 1;
    if (ph < G.duty) o['f' + s] = [0, 0, S / 2 - S * ph / G.duty, 0];
    else { const u = (ph - G.duty) / (1 - G.duty); o['f' + s] = [0, G.lift * Math.sin(Math.PI * u) * Math.min(1, v / 0.2), -S / 2 + S * sm(u), 45 * Math.sin(Math.PI * Math.min(1, u * 1.2))]; } }
  return o;
}
const NECK_S = [0, 0, 0, 0, 0, 0];
const NECK_UP = [-12, -10, -8, 6, 8, 6];          // 警戒：伸直往上
const NECK_FLY = [-24, -28, -20, 22, 26, 14];      // 飛行：頸縮成 S、頭往後靠到肩上（鷺飛行的招牌姿勢）
const nk = (A, B, u) => A.map((x, i) => lerp(x, B[i], u));
export const BIRD_SC = {
  idle: { dur: 4, at: (t) => ({ w: WING.fold, fL: [0, 0, 0, 0], fR: [0, 0, 0, 0], neck: NECK_S.map((x, i) => x + (i > 3 ? 2 * Math.sin(t * 1.6) : 0)), y: 0.004 * Math.sin(t * 2.2), neckYaw: 8 * Math.sin(t * 0.9) }) },
  walk: { dur: 2 * WALK.T, loop: true, v: () => WALK.v, at: (t) => { const L = walkLegs(t, WALK.v), ph = t / WALK.T;
    return { ...L, w: WING.fold, y: -0.01 + 0.008 * Math.cos(4 * Math.PI * ph), roll: 2.5 * Math.sin(2 * Math.PI * ph), neck: [0, 0, 0, 0, 0, 0].map((x, i) => (i < 3 ? 4 : -4) * Math.sin(4 * Math.PI * ph - 0.6)), label: '走' }; } },
};
const legH = (dx, dy, dz, fp = 0) => Object.assign([dx, dy, dz, fp], { hip: 1 });
const TRAIL = () => legH(0, -0.04, -0.62, 70);              // 飛行：兩腳往後伸直
const FPITCH = 30, FLIFT = 1.4, FV = 2.6, FT = 0.42;        // 飛行俯仰、高度、速度、拍翅週期
const mixLeg = (A, B, u) => { if (!A) return B; const o = A.map((x, i) => lerp(x, B[i], u)); if (A.hip && B.hip) o.hip = 1; return o; };
// 起飛（受驚飛起）：蹲低、翅膀舉起 → 蹬地跳起、大力下拍 → 腳往後收、頸縮成 S、一邊爬升一邊加速
const TK = { c0: 0.1, c1: 0.45, j: 0.6, tuck: 1.4, end: 3.2 };
function takeoffAt(t) {
  const cr = K(t, [[TK.c0, 0], [TK.c1, 1], [TK.j, 0.2], [TK.j + 0.15, 0]]);
  const air = sm((t - TK.c1) / (TK.end - TK.c1)), lift = K(t, [[TK.c1, 0], [TK.j + 0.15, 0.18], [1.2, 0.5], [2.2, 1.05], [TK.end, FLIFT]]);
  const fl = t < TK.c1 - 0.15 ? WING.fold : null;
  const per = lerp(0.32, FT, sm((t - TK.j) / 1.6)), amp = K(t, [[TK.c1 - 0.15, 0], [TK.j, 1]]);
  const ph = t < TK.c1 ? 0 : (t - TK.c1) / per;
  const W = t < TK.c1 - 0.15 ? WING.fold : t < TK.c1 ? mixW(WING.fold, WING.up, sm((t - TK.c1 + 0.15) / 0.15)) : flap(ph, 1);
  const tu = sm((t - TK.j) / (TK.tuck - TK.j)), stand = legH(0, -0.6, 0.02, 0);
  const leg = t < TK.j ? null : mixLeg(stand, TRAIL(), tu);
  return { w: W, lift: lift - 0.07 * cr, pitch: lerp(-5 * cr, FPITCH, sm((t - TK.j) / 1.2)) + 6 * cr, neck: nk(NECK_S.map(x => x), NECK_FLY, sm((t - TK.j) / 1.0)).map((x, i) => x + (i < 3 ? 10 : -6) * cr),
    fL: leg || [0, 0, 0, 0], fR: leg || [0, 0, 0, 0], tail: -8 * cr, label: t < TK.j ? '起飛（蹲）' : '起飛' };
}
// 飛行循環：慢而深的拍翅；下拍時身體被往上抬一點
function flyAt(t) { const ph = t / FT, W = flap(ph, 1);
  return { w: W, lift: FLIFT + 0.03 * Math.sin(2 * Math.PI * (ph - 0.15)), pitch: FPITCH + 2 * Math.sin(2 * Math.PI * ph), neck: NECK_FLY.map((x, i) => x + (i > 3 ? 2 * Math.sin(2 * Math.PI * ph) : 0)), fL: TRAIL(), fR: TRAIL(), tail: 4, label: '飛行' }; }
// 降落：滑翔下降（翅膀張開）→ 腳往前放、頸伸出 → 翅膀往前撐開煞車、身體仰起 → 落地、收翅
const LD = { glide: 1.0, flare: 1.7, touch: 2.15, fold: 3.1, end: 3.4 };
function landAt(t) {
  const lift = K(t, [[0, FLIFT], [LD.glide, 0.8], [LD.flare, 0.25], [LD.touch, 0], [LD.touch + 0.12, -0.06], [LD.touch + 0.5, 0]]);
  let W; if (t < 0.4) W = flap(t / FT, 1); else if (t < LD.flare - 0.2) W = mixW(flap(0.4 / FT, 1), WING.open, sm((t - 0.4) / 0.3));
  else if (t < LD.touch + 0.1) W = mixW(WING.open, WING.flare, sm((t - LD.flare + 0.2) / 0.3)) ; else W = mixW(WING.flare, WING.fold, sm((t - LD.touch - 0.1) / (LD.fold - LD.touch - 0.1)));
  if (t > LD.flare && t < LD.touch) { const f = flap((t - LD.flare) / 0.3, 0.6); W = mixW(W, f, 0.35); }
  const legF = legH(0, -0.58, 0.22, 0), down = sm((t - LD.glide) / (LD.flare - LD.glide));
  const legs = t < LD.touch ? mixLeg(TRAIL(), legF, down) : null;
  const pitch = K(t, [[0, FPITCH], [LD.glide, 15], [LD.flare, -12], [LD.touch, -8], [LD.touch + 0.4, 4], [LD.end, 0]]);
  return { w: W, lift, pitch, neck: nk(NECK_FLY, NECK_S, sm((t - LD.glide + 0.3) / 0.9)), fL: legs || [0, 0, 0, 0], fR: legs || [0, 0, 0, 0], tail: K(t, [[LD.flare, 0], [LD.touch, -20], [LD.end, 0]]), label: '降落' };
}
const legsFromLift = (P) => P;
// 倒地：腳軟、翅膀半張撲兩下 → 往一側倒下、側躺，頸軟垂到地上，翅膀攤開
function deathAt(t, dir) {
  const u = K(t, [[0.25, 0], [1.1, 1]]), fl = K(t, [[0, 0], [0.12, 1], [0.7, 0.6], [1.2, 0.2]]);
  const W = mixW(mixW(WING.fold, flap(t / 0.28, 0.7), fl), { sh: [-20, -10, 0], el: [0, 20, 0], wr: [0, -20, 0] }, K(t, [[0.8, 0], [1.3, 1]]));
  const kn = K(t, [[0.1, 0], [0.6, 1]]);
  const Wup = mixW(W, mixW(WING.fold, { sh: [-10, -40, 0], el: [0, 80, 0], wr: [0, -80, 0] }, 0.5), K(t, [[0.7, 0], [1.3, 1]]));
  return { [dir > 0 ? 'wL' : 'wR']: Wup, [dir > 0 ? 'wR' : 'wL']: W, lift: -0.62 * u - 0.12 * kn * (1 - u), roll: dir * 82 * K(t, [[0.4, 0], [1.25, 1]]), pitch: K(t, [[0.3, 0], [1.2, 18]]),
    neck: NECK_S.map((x, i) => K(t, [[0.5, 0], [1.4, [20, 18, 14, 10, 6, 0][i]]])), tail: 10 * u,
    fL: legH(0, -0.42 + 0.12 * u, 0.08 + 0.15 * u, 30 * u), fR: legH(0, -0.42 + 0.12 * u, 0.12 + 0.12 * u, 30 * u), label: '倒地' };
}
Object.assign(BIRD_SC, {
  takeoff: { dur: TK.end, camY: 1, v: (t) => K(t, [[TK.j, 0], [1.4, 1.2], [TK.end, FV]]), at: takeoffAt },
  fly: { dur: 4 * FT, camY: 1, v: () => FV, at: flyAt },
  land: { dur: LD.end, camY: 1, v: (t) => K(t, [[0, FV], [LD.glide, 2.0], [LD.flare, 1.2], [LD.touch, 0.3], [LD.touch + 0.4, 0]]), at: landAt },
  alert: { dur: 3.0, at: (t) => { const u = K(t, [[0.1, 0], [0.45, 1], [2.5, 1], [2.9, 0]]);
    return { w: WING.fold, fL: [0, 0, 0, 0], fR: [0, 0, 0, 0], neck: nk(NECK_S, NECK_UP, u), y: 0.02 * u, pitch: -6 * u,
      neckYaw: K(t, [[0.5, 0], [0.8, 40], [1.4, 40], [1.75, -40], [2.3, -40], [2.6, 0]]), beak: 0, label: '警戒' }; } },
  // 啄魚：慢慢縮頸成 S、身體前傾 → 一瞬間往前下方刺出 → 抬頭吞下
  strike: { dur: 2.4, at: (t) => { const coil = K(t, [[0.1, 0], [0.9, 1], [1.05, 1], [1.12, 0]]), stab = K(t, [[1.05, 0], [1.15, 1], [1.45, 1], [1.7, 0]]);
    const n = NECK_S.map((x, i) => x + coil * [-6, 10, 18, -14, -10, 0][i] + stab * [26, 18, 10, 12, 8, 6][i] + K(t, [[1.7, 0], [1.9, 1], [2.1, 0]]) * (i > 3 ? -12 : 0));
    return { w: WING.fold, fL: [0, 0, 0, 0], fR: [0, 0, 0, 0], neck: n, pitch: 10 * coil + 22 * stab, y: -0.03 * (coil + stab), label: '啄魚' }; } },
  deathL: { dur: 2.6, at: (t) => deathAt(t, 1) },
  deathR: { dur: 2.6, at: (t) => deathAt(t, -1) },
  hit1: { dur: 0.75, at: (t) => { const u = K(t, [[0, 0], [0.08, 1], [0.6, 0]]); return { w: mixW(WING.fold, WING.open, 0.35 * K(t, [[0, 0], [0.1, 1], [0.5, 0]])), fL: [0, 0, 0, 0], fR: [0, 0, 0, 0], neck: NECK_S.map((x, i) => x - 10 * u * (i < 3 ? 1 : -0.5)), pitch: -8 * u, roll: 6 * u, label: '被打輕' }; } },
  hitHeavy: { dur: 1.6, v: (t) => t > 0.05 && t < 0.5 ? -0.25 * Math.sin(Math.PI * (t - 0.05) / 0.45) : 0, at: (t) => { const u = K(t, [[0, 0], [0.1, 1], [0.5, 0.6], [1.3, 0]]), wg = K(t, [[0, 0], [0.12, 1], [0.7, 0.6], [1.3, 0]]);
    const hop = t > 0.08 && t < 0.42 ? Math.sin(Math.PI * (t - 0.08) / 0.34) : 0;
    return { w: mixW(WING.fold, flap(t / 0.3, 0.8), wg), lift: 0.12 * hop, fL: [0, 0.03 * hop, 0, 20 * hop], fR: [0, 0.03 * hop, 0, 20 * hop], neck: NECK_S.map((x, i) => x - 16 * u * (i < 3 ? 1 : -0.5)), pitch: -14 * u, roll: 8 * u, label: '被打重' }; } },
});
export class Bird {
  constructor(root, mesh) {
    this.obj = root; this.B = {}; root.traverse(o => { if (o.isBone) this.B[o.name] = o; });
    this.bind = {}; for (const n in this.B) this.bind[n] = { q: this.B[n].quaternion.clone(), p: this.B[n].position.clone() };
    root.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(mesh); this.groundY = box.min.y;
    this.W = {}; for (const n in this.B) this.W[n] = this.B[n].getWorldPosition(new V());
    this.legs = {}; for (const s of ['L', 'R']) { const nm = NAMES['leg' + s], p = nm.map(n => this.W[n]);
      this.legs[s] = { nm, a: p[0].distanceTo(p[1]), b: p[1].distanceTo(p[2]), ankle0: p[2].clone(), foot0: p[3].clone() }; }
  }
  run(SC) { const fps = 30, n = Math.round(SC.dur * fps), fr = []; let x = 0, z = 0, psi = 0;
    for (let i = 0; i <= n; i++) { const t = i / fps, P = SC.at(t, this); if (i) { const v = SC.v ? SC.v(t) : 0, w = SC.w ? SC.w(t) : 0; psi += w / fps; x += Math.sin(psi) * v / fps; z += Math.cos(psi) * v / fps; }
      fr.push({ ...P, t, x, z: SC.inPlace ? 0 : z, psi, y: P.y || 0, lift: P.lift || 0 }); } return fr; }
  bake(frames, name) { const names = Object.keys(this.B), tr = {}, times = []; for (const n of names) tr[n] = { q: [], p: [] };
    frames.forEach((fr, i) => { this.pose(fr); times.push(i / 30); for (const n of names) { tr[n].q.push(...this.B[n].quaternion.toArray()); tr[n].p.push(...this.B[n].position.toArray()); } });
    const kt = []; for (const n of names) { kt.push(new THREE.QuaternionKeyframeTrack(n + '.quaternion', times, tr[n].q)); if (n === NAMES.pelvis) kt.push(new THREE.VectorKeyframeTrack(n + '.position', times, tr[n].p)); }
    return new THREE.AnimationClip(name, (frames.length - 1) / 30, kt); }
  reset() { for (const n in this.B) { this.B[n].quaternion.copy(this.bind[n].q); this.B[n].position.copy(this.bind[n].p); } this.obj.updateMatrixWorld(true); }
  rotW(n, axis, ang) {      // 繞世界軸轉（保持子骨相對關係）
    if (!ang) return; const b = this.B[n], pw = b.parent.getWorldQuaternion(new Q()), bw = b.getWorldQuaternion(new Q());
    const r = new Q().setFromAxisAngle(axis, ang); b.quaternion.copy(pw.invert().multiply(r).multiply(bw)); b.updateMatrixWorld(true); }
  wp(n) { return this.B[n].getWorldPosition(new V()); }
  aim(n, child, target) {      // 讓 n→child 的方向指向 target（世界座標）
    const b = this.B[n], p = this.wp(n), c = this.wp(child), from = c.sub(p).normalize(), to = target.clone().sub(p).normalize();
    const r = new Q().setFromUnitVectors(from, to), pw = b.parent.getWorldQuaternion(new Q()), bw = b.getWorldQuaternion(new Q());
    b.quaternion.copy(pw.invert().multiply(r).multiply(bw)); b.updateMatrixWorld(true); }
  pose(P) {
    this.reset(); const N = NAMES, o = {};
    // 身體：整體升降、俯仰（+＝頭往下）、左右滾
    const pel = this.B[N.pelvis];
    if (P.y || P.dz) { pel.position.add(new V(0, P.y || 0, P.dz || 0).applyQuaternion(pel.parent.getWorldQuaternion(new Q()).invert()).divide(pel.parent.getWorldScale(new V()))); pel.updateMatrixWorld(true); }
    if (P.lift) { pel.position.add(new V(0, P.lift, 0).applyQuaternion(pel.parent.getWorldQuaternion(new Q()).invert()).divide(pel.parent.getWorldScale(new V()))); pel.updateMatrixWorld(true); }
    this.rotW(N.pelvis, X, (P.pitch || 0) * D); this.rotW(N.pelvis, Z, (P.roll || 0) * D); this.rotW(N.pelvis, Y, (P.yaw || 0) * D);
    const pb = this.bindWorldQ(N.pelvis), dq = pel.getWorldQuaternion(new Q()).multiply(pb.invert());      // 身體相對綁定的旋轉：之後的頸、翅、尾都用身體座標軸
    const bx = X.clone().applyQuaternion(dq), by = Y.clone().applyQuaternion(dq), bz = Z.clone().applyQuaternion(dq);
    for (const n of N.spine) this.rotW(n, bx, (P.spine || 0) / 3 * D);
    // 頸：每節俯仰（S 彎），nk＝陣列或整體
    const nk = P.neck || [0, 0, 0, 0, 0, 0];
    N.neck.forEach((n, i) => { this.rotW(n, bx, (nk[i] || 0) * D); if (P.neckYaw) this.rotW(n, by, P.neckYaw / 6 * D); });
    if (P.beak) this.rotW(N.beak, bx, P.beak * D);
    // 尾
    N.tail.forEach(n => this.rotW(n, bx, (P.tail || 0) / 3 * D));
    // 翅膀：sh＝肩（[繞 z 拍動上下, 繞 y 前後收, 繞 x 扭]）、el＝肘、wr＝腕，左右鏡像
    for (const s of ['L', 'R']) { const nm = N['wing' + s], m = s === 'L' ? 1 : -1, W = P['w' + s] || P.w || {}; if (!P['w' + s] && !P.w) continue;
      const j = [W.sh || [0, 0, 0], W.el || [0, 0, 0], W.wr || [0, 0, 0]];
      j.forEach((a, i) => { this.rotW(nm[i], bz, m * a[0] * D); this.rotW(nm[i], by, m * a[1] * D); this.rotW(nm[i], bx, a[2] * D); }); }
    // 腳：踝目標（世界，相對綁定踝的位移 [dx,dy,dz]）、腳掌俯仰 fp
    for (const s of ['L', 'R']) { const L = this.legs[s], T = P['f' + s]; if (!T) continue;
      const hip = this.wp(L.nm[0]), tgt = T.hip ? hip.clone().add(new V(T[0], T[1], T[2])) : L.ankle0.clone().add(new V(T[0], T[1], T[2]));
      const d = Math.min(hip.distanceTo(tgt), (L.a + L.b) * 0.999), dir = tgt.clone().sub(hip).normalize();
      const ca = (L.a * L.a + d * d - L.b * L.b) / (2 * L.a * d), al = Math.acos(Math.max(-1, Math.min(1, ca)));
      const back = new V(0, 0, -1), side = new V().crossVectors(dir, back).normalize(), bend = new V().crossVectors(side, dir).normalize();
      const knee = hip.clone().add(dir.clone().multiplyScalar(L.a * Math.cos(al))).add(bend.multiplyScalar(L.a * Math.sin(al)));
      this.aim(L.nm[0], L.nm[1], knee); this.aim(L.nm[1], L.nm[2], hip.clone().add(dir.multiplyScalar(d)));
      // 腳掌：回綁定世界朝向，再依 fp 翻（腳趾往下捲為正）
      const fb = this.B[L.nm[2]], want = this.bindWorldQ(L.nm[2]); if (T[3]) want.premultiply(new Q().setFromAxisAngle(X, T[3] * D));
      fb.quaternion.copy(fb.parent.getWorldQuaternion(new Q()).invert().multiply(want)); fb.updateMatrixWorld(true);
      o[s] = { ankle: this.wp(L.nm[2]).toArray(), knee: this.wp(L.nm[1]).toArray(), toe: this.wp(L.nm[3]).toArray(), reach: d / (L.a + L.b) }; }
    return o;
  }
  bindWorldQ(n) { if (!this._bwq) { this._bwq = {}; const save = {}; } if (!this._bwq[n]) { const c = {}; for (const k in this.B) c[k] = [this.B[k].quaternion.clone(), this.B[k].position.clone()];
      this.reset(); this._bwq[n] = this.B[n].getWorldQuaternion(new Q()); for (const k in this.B) { this.B[k].quaternion.copy(c[k][0]); this.B[k].position.copy(c[k][1]); } this.obj.updateMatrixWorld(true); }
    return this._bwq[n].clone().premultiply(this.obj.parent ? new Q() : new Q()); }
}
