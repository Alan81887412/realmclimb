// 倒地（離線）：前腳先撐不住跪下 → 後腳垮 → 撐地全部消失、軀幹往一側翻成側躺（略過頭再回穩）。
// 腿：撐地時蹄固定在地上、關節照解剖方向折；翻倒後漸變成放鬆姿勢。每格用整個模型的實際外形算貼地，不穿地。
import * as THREE from 'three';
import { GAITS, applyBody, solveLegTg, planBody, D2R } from './gait.js';
import { K } from './actions.js';

const KEYS = ['LF', 'RF', 'LH', 'RH'];
// 髖的翻滾角（度）：先往反方向晃一下 → 慢慢失去平衡 → 照重力越倒越快 → 落地小彈 → 回穩
const ROLL = [[0.30, 0], [0.42, -4], [0.58, 2], [0.75, 10], [0.92, 28], [1.06, 55], [1.17, 80], [1.23, 90], [1.32, 82], [1.45, 88], [1.6, 85]];
// 犬科：不翻過頭（不回彈），避免頭先撞地把身體頂起再掉
const ROLL_PAW = [[0.30, 0], [0.42, -4], [0.58, 2], [0.75, 10], [0.92, 28], [1.06, 52], [1.18, 74], [1.28, 84], [1.40, 87], [1.55, 85]];
let ROLLK = ROLL;
const rollAt = (t) => K(t, ROLLK);
const tAt = (deg) => { for (let t = 0; t < 3; t += 0.005) if (rollAt(t) >= deg) return t; return 3; };
const T_UP = tAt(12), T_DOWN = tAt(55), LIMP_T = 0.35;      // 上側腿、著地側腿開始放鬆的時間；放鬆過程固定 0.35 秒（不跟翻滾速度，避免單格跳）
const IDLE = GAITS.idle;

// 站姿肩高／髖高：岩羊沿用已認可的值，其他物種由站立步態規劃算出
function standOf(rig) {
  if (rig._stand) return rig._stand;
  if (Math.abs(rig.legLen - 1.07) < 0.02) return (rig._stand = [0.086, 0.090]);
  const P = planBody(rig, GAITS.idle, 24); const m = (a) => a.reduce((x, y) => x + y, 0) / a.length;
  return (rig._stand = [m(P.hS), m(P.hH)]);
}
function poseDeath(rig, t, dir, standS, standH) {
  const bF = K(t, [[0.10, 0], [0.70, 1]]), bH = K(t, [[0.05, 0], [0.55, 1]]);      // 腿軟下去（後半身先垮）
  const limp = K(t, [[0.62, 0], [1.25, 1]]);
  const sc = rig.legLen / 1.07, fK = rig.legs.LF.n3 ? 0.15 : (rig.deathFK ?? 1), hS = standS - 0.14 * sc * fK * bF, hH = standH - 0.17 * sc * bH;      // 4 節前腿（沒有肘）縮不了太短：前身只降 4 成，腕保持打直
  const X = {
    neck: K(t, [[0, 0], [0.1, -8], [0.45, 16], [1.0, 20], [1.5, 16]]),
    head: K(t, [[0, 0], [0.45, 6], [1.2, 4]]),
    neckYaw: dir * K(t, [[0.5, 0], [1.05, 26], [1.5, 22]]),
    tail: K(t, [[0, 0], [0.4, 10], [1.2, 22]]),
    // 尾巴天生往一側彎的（猛虎）：倒向另一側時尾巴會朝天，往著地側擺 80° 讓尾巴躺回地上
    tailYaw: rig.paw && rig.tailCurl && dir === -rig.tailCurl ? rig.tailCurl * 80 * K(t, [[0.6, 0], [1.3, 1]]) : 0,
    spine: K(t, [[0, 0], [0.4, 5], [1.2, 2]]),
    // 胸腔比髖晚 0.12 秒翻、頭頸再晚 0.08 秒：身體像有脊椎一樣扭著倒，不是一塊硬板
    spineRoll: -dir * (rollAt(t - 0.12) - rollAt(t)),
    neckRoll: -dir * (rollAt(t - 0.20) - rollAt(t - 0.12)),
  };
  const d = applyBody(rig, hS, hH, 0, X.spine * D2R, 0, { ...X, spine: 0 });
  const rd = rollAt(t), roll = -dir * rd * D2R, sc2 = rig.legLen / 1.07;
  const piv = pivotOf(rig, dir);      // 翻滾支點（x, y），跟 applyRoll 一致
  for (const k of KEYS) {
    const L = rig.legs[k], kind = L.kind, side = k[0] === 'L' ? 1 : -1, down = side === dir;
    // 上側的腿：身體一開始倒就被帶離地面；著地側的腿：撐到身體快貼地才放鬆
    const dl = rig.deathDownLead || 0;      // 水豚：腳掌是高 0.28 的剛體塊，著地側腳撐太久會把身體頂起再掉 → 提早放鬆
    const lp = down ? K(t, [[T_DOWN - dl, 0], [T_DOWN - dl + LIMP_T, 1]]) : Math.max(limp, K(t, [[T_UP, 0], [T_UP + LIMP_T, 1]]));
    const yA = rig.groundY + L.clear, zIdle = L.bindJ[0].z + IDLE[kind].zStrike, b = kind === 'front' ? bF : bH;
    const DK = rig.deathK || [46, 22, 58];      // 後腳飛節：站姿值、腿軟時加多少、放鬆時（夜鉤猞站姿飛節就彎，另給）
    const anch = kind === 'front' ? { c: 30 * b, e: 26 - 26 * b } : { k: DK[0] + DK[1] * b, e: 26 - 24 * b };
    // 撐地的蹄釘在地上：把地面錨點換回「翻滾前的身體座標」（繞支點反轉 roll）
    const xA = L.bindJ[L.last].x, ca = Math.cos(-roll), sa = Math.sin(-roll), rx = xA - piv[0], ry = yA - piv[1];
    const lx = piv[0] + rx * ca - ry * sa, ly = piv[1] + rx * sa + ry * ca;
    const gz = L.bindJ[0].z, gy = rig.bind[L.names[0]].wp.y, xN = L.bindJ[L.last].x;
    const lat = (down ? -(rig.deathLat ?? 0.05) * dir : 0.30 * dir) * sc;      // 著地側的腳往身體下方收（夜鉤猞後腳長，收不夠會把身體撐高）
    const Ltot = L.seg.reduce((x, y) => x + y, 0), lr = kind === 'front' ? 0.76 : 0.70;      // 放鬆時腿長：照各物種實際腿長
    const limpT = kind === 'front' ? { P: [gz + 0.12 * sc, gy - lr * Ltot], c: 32, e: -12 } : { P: [gz - 0.12 * sc, gy - lr * Ltot], k: DK[2], e: -12 };
    // 新物種（非犬科）：撐地的蹄也要反轉 roll，才會平貼地面（否則蹄跟著身體歪、球節穿地，整隻被抬起）
    const hoofRoll = rig.useTrunkPivot && !L.paw && down ? -roll * (1 - lp) : 0;
    const tg = { hoofRoll, minD: kind === 'rear' ? 0.66 : 0.62, cW: Math.min(1, lp), key: k, stance: lp < 0.01, s: Math.asin(Math.min(1, lp)) / Math.PI, hoofW: lp * 0.9, hoofPitch: 0, latMax: 0.34 * sc,
      P: [zIdle + (limpT.P[0] - zIdle) * lp, ly + (limpT.P[1] - ly) * lp],
      x: lx + (xN + lat - lx) * lp,
      c: kind === 'front' ? anch.c + (limpT.c - anch.c) * lp : 0,
      e: anch.e + (limpT.e - anch.e) * lp };
    if (kind === 'rear') tg.k = anch.k + (limpT.k - anch.k) * lp;
    if (L.paw && down) tg.pawRoll = -roll * (1 - lp);
    d.legs[k] = solveLegTg(rig, k, tg);
  }
  return { d, limp };
}

// 根骨翻滾＋位移（世界座標，繞根骨的前後軸）
function applyRoll(rig, roll, dx, dy, pivot) {
  const root = rig.B['root'];
  root.updateWorldMatrix(true, false);
  const wp = new THREE.Vector3().setFromMatrixPosition(root.matrixWorld);
  const wq = root.getWorldQuaternion(new THREE.Quaternion());
  const r = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), roll);
  const pv = pivot || wp;
  const np = wp.clone().sub(pv).applyQuaternion(r).add(pv).add(new THREE.Vector3(dx, dy, 0));
  const nq = r.multiply(wq);
  const pinv = root.parent.matrixWorld.clone().invert();
  root.position.copy(np.applyMatrix4(pinv));
  root.quaternion.copy(root.parent.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(nq));
  root.updateMatrixWorld(true);
}

function meshMinY(mesh, stride = 3, skip = null) {
  mesh.updateMatrixWorld(true); mesh.skeleton.update();
  const v = new THREE.Vector3(); let m = Infinity; const n = mesh.geometry.attributes.position.count;
  const si0 = mesh.geometry.attributes.skinIndex, sw0 = mesh.geometry.attributes.skinWeight;
  for (let i = 0; i < n; i += stride) { if (skip) { let b = -1, bw = 0; for (let k = 0; k < 4; k++) if (sw0.getComponent(i, k) > bw) { bw = sw0.getComponent(i, k); b = si0.getComponent(i, k); } if (skip.has(b)) continue; } mesh.getVertexPosition(i, v); v.applyMatrix4(mesh.matrixWorld); if (v.y < m) m = v.y; }
  return m;
}

// 軀幹量測（站姿）：腹底高度、左右半寬（只看主要權重在軀幹骨的頂點，取髖～肩之間）
// 翻滾支點：岩羊、野鹿沿用已認可的值；其他物種用軀幹量測（腹側邊緣：半寬 ×0.8；高度讓側腹翻到底時貼地）
function pivotOf(rig, dir) {
  const sc = rig.legLen / 1.07, T = rig.useTrunkPivot && rig._trunk;
  if (T) { const W = dir > 0 ? T.wL : T.wR; return [dir * 0.8 * W, rig.groundY + 0.2 * W + 0.04 * rig.legLen / 1.07]; }      // 支點高＝翻 90° 時側腹剛好貼地（不再懸空後掉下）
  return [dir * 0.20 * sc, rig.groundY + 0.42 * sc];
}
export function trunkOf(rig, mesh) {
  if (rig._trunk) return rig._trunk;
  const st = standOf(rig); poseDeath(rig, 0, 1, st[0], st[1]); mesh.updateMatrixWorld(true);
  const g = mesh.geometry, pos = g.attributes.position, si = g.attributes.skinIndex, sw = g.attributes.skinWeight, v = new THREE.Vector3();
  const zH = rig.legs.LH.bindJ[0].z, zS = rig.legs.LF.bindJ[0].z, z0 = Math.min(zH, zS), z1 = Math.max(zH, zS);
  let yb = Infinity, wL = 0, wR = 0;
  for (let i = 0; i < pos.count; i++) {
    let best = -1, bw = 0; for (let k = 0; k < 4; k++) { const w = sw.getComponent(i, k); if (w > bw) { bw = w; best = si.getComponent(i, k); } }
    const bn = mesh.skeleton.bones[best]?.name || ''; if (!/^(root|hips|spine|chest|pelvis)/i.test(bn)) continue;
    mesh.getVertexPosition(i, v); v.applyMatrix4(mesh.matrixWorld);
    if (v.z < z0 || v.z > z1) continue;
    yb = Math.min(yb, v.y); wL = Math.max(wL, v.x); wR = Math.max(wR, -v.x);
  }
  return (rig._trunk = { yb: yb - rig.groundY, wL, wR });
}
export function simulateDeath(rig, mesh, dir = 1, dur = 2.8, fps = 30) {
  if (rig.tailCurl === undefined) { const tn = ['tail_07', 'tail4'].find(n => rig.bind[n]), t0 = rig.bind['tail1'] || rig.bind['tail_01'];
    const dx = tn && t0 ? rig.bind[tn].wp.x - t0.wp.x : 0; rig.tailCurl = Math.abs(dx) > 0.1 ? Math.sign(dx) : 0; }
  ROLLK = rig.paw || rig.deathNoBounce ? ROLL_PAW : ROLL;      // 水豚（deathNoBounce）：不翻過頭回彈（著地側腳還撐著時翻過頭會把身體頂起再掉）
  const n = Math.round(dur * fps);
  // 站姿高度：用站立片段的規劃值（近似）
  const st = standOf(rig), standS = st[0], standH = st[1];
  // 翻倒：慢慢失去平衡 → 加速倒下 → 落地小彈一下 → 回穩
  if (rig.useTrunkPivot) trunkOf(rig, mesh);
  const pp = pivotOf(rig, dir), pivot = new THREE.Vector3(pp[0], pp[1], 0);
  const raw = [];
  // 新物種（非犬科）：著地側撐地的腿，球節那節（野豬的懸蹄垂得很低）不算穿地；蹄本身仍要算
  const downSkip = new Set(); if (!rig.paw) mesh.skeleton.bones.forEach((b, i) => { const nm = b.name.replace(/\./g, ''); for (const k of ['LF', 'LH', 'RF', 'RH']) if (k[0] === (dir > 0 ? 'L' : 'R') && rig.legs[k].names[rig.legs[k].last - 1] === nm) downSkip.add(i); });
  for (let i = 0; i <= n; i++) {
    const t = i / fps, rd = rollAt(t), roll = -dir * rd * D2R;
    const { limp } = poseDeath(rig, t, dir, standS, standH);
    applyRoll(rig, roll, 0, 0, pivot);
    raw.push({ t, roll, rd, dx: 0, limp, need: rig.groundY - meshMinY(mesh, 3, rig.useTrunkPivot && !rig.paw && t < T_DOWN + LIMP_T ? downSkip : null) });   // need > 0：要往上抬才不穿地
  }
  // 垂直：翻倒前（<10°）由腿撐住，不動；之後貼地：往上立刻（不穿地），往下照重力落
  let y = 0, vy = 0; const out = [];
  for (let i = 0; i <= n; i++) {
    const r = raw[i], dt = 1 / fps;
    if (r.rd < 10) { y = 0; vy = 0; }
    else { vy -= 6.0 * dt; y += vy * dt; if (y < r.need) { y = r.need; vy = Math.max(0, vy) * 0; } }
    out.push({ ...r, dy: y });
  }
  if (rig.deathMono) {      // 水豚：身體只往下不回彈——高度取「之後各格不穿地所需高度」的最大值（只降不升、且每格都不穿地）
    let m = -Infinity; for (let i = n; i >= 0; i--) { if (raw[i].rd >= 10) m = Math.max(m, raw[i].need); out[i].dy = raw[i].rd < 10 ? 0 : Math.min(0, m); }
  }
  out.pivot = pivot;
  return out;
}

export function applyDeathFrame(rig, fr, dir) {
  const st = standOf(rig), sc = rig.legLen / 1.07;
  const r = poseDeath(rig, fr.t, dir, st[0], st[1]); window.__dl = r.d.legs;
  const pp = pivotOf(rig, dir); applyRoll(rig, fr.roll, fr.dx, fr.dy, new THREE.Vector3(pp[0], pp[1], 0));
}

export function bakeDeath(rig, frames, dir, name, fps = 30) {
  const names = Object.keys(rig.B), times = [], tracks = {};
  for (const nm of names) tracks[nm] = { q: [], p: [] };
  frames.forEach((fr, i) => { applyDeathFrame(rig, fr, dir); times.push(i / fps);
    for (const nm of names) { const b = rig.B[nm]; tracks[nm].q.push(...b.quaternion.toArray()); tracks[nm].p.push(...b.position.toArray()); } });
  const kt = [];
  for (const nm of names) { kt.push(new THREE.QuaternionKeyframeTrack(nm + '.quaternion', times, tracks[nm].q));
    if (nm === 'root') kt.push(new THREE.VectorKeyframeTrack(nm + '.position', times, tracks[nm].p)); }
  return new THREE.AnimationClip(name, (frames.length - 1) / fps, kt);
}
