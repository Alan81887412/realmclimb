// 玩家／NPC（Mixamo 人形骨架）動作產生器。做法同鷺：每格一組參數 → 由綁定姿勢出發，身體用世界軸旋轉、手臂用角度（FK）、腳用兩骨解（膝往前）。
import * as THREE from 'three';
const V = THREE.Vector3, Q = THREE.Quaternion, D = Math.PI / 180;
const X = new V(1, 0, 0), Y = new V(0, 1, 0), Z = new V(0, 0, 1);
const K = (t, keys) => { if (t <= keys[0][0]) return keys[0][1];
  for (let i = 1; i < keys.length; i++) if (t <= keys[i][0]) { const [a, va] = keys[i - 1], [b, vb] = keys[i]; const u = (t - a) / (b - a), s = u * u * (3 - 2 * u); return va + (vb - va) * s; }
  return keys[keys.length - 1][1]; };
const sm = (u) => { u = Math.max(0, Math.min(1, u)); return u * u * (3 - 2 * u); };
const lerp = (a, b, u) => a + (b - a) * u;
export { K, sm, lerp };
export const HUMAN_SC = { idle: { dur: 1, at: () => ({}) },
  t1: { at: () => ({ aL: { ab: 8, sw: 5, el: 15 }, aR: { ab: 8, sw: 5, el: 15 }, fL: [0, 0, 0, 0], fR: [0, 0, 0, 0] }) },
  t2: { at: () => ({ aL: { ab: 20, sw: 60, el: 90 }, aR: { ab: 80, sw: 0, el: 0 }, fL: [0, 0.25, 0.2, 0], fR: [0, 0, -0.1, 0], spine: [10, 20, 0], head: [-10, 20] }) },
};
export class Human {
  constructor(root, mesh) {
    this.obj = root; this.B = {}; root.traverse(o => { if (o.isBone) this.B[o.name.replace(/^mixamorig:?/, '')] = o; });
    this.bind = {}; for (const n in this.B) this.bind[n] = { q: this.B[n].quaternion.clone(), p: this.B[n].position.clone() };
    root.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(mesh); this.groundY = box.min.y; this.height = box.max.y - box.min.y;
    this.W = {}; this.WQ = {}; for (const n in this.B) { this.W[n] = this.B[n].getWorldPosition(new V()); this.WQ[n] = this.B[n].getWorldQuaternion(new Q()); }
    this.leg = {}; for (const s of ['Left', 'Right']) { const a = this.W[s + 'UpLeg'], b = this.W[s + 'Leg'], c = this.W[s + 'Foot'];
      this.leg[s] = { a: a.distanceTo(b), b: b.distanceTo(c), foot0: c.clone() }; }
  }
  reset() { for (const n in this.B) { this.B[n].quaternion.copy(this.bind[n].q); this.B[n].position.copy(this.bind[n].p); } this.obj.updateMatrixWorld(true); }
  rotW(n, axis, ang) { if (!ang || !this.B[n]) return; const b = this.B[n], pw = b.parent.getWorldQuaternion(new Q()), bw = b.getWorldQuaternion(new Q());
    b.quaternion.copy(pw.invert().multiply(new Q().setFromAxisAngle(axis, ang)).multiply(bw)); b.updateMatrixWorld(true); }
  wp(n) { return this.B[n].getWorldPosition(new V()); }
  aimDir(n, child, dir) { const b = this.B[n], from = this.wp(child).sub(this.wp(n)).normalize(), r = new Q().setFromUnitVectors(from, dir.clone().normalize());
    const pw = b.parent.getWorldQuaternion(new Q()), bw = b.getWorldQuaternion(new Q()); b.quaternion.copy(pw.invert().multiply(r).multiply(bw)); b.updateMatrixWorld(true); }
  setWorldQ(n, q) { const b = this.B[n]; b.quaternion.copy(b.parent.getWorldQuaternion(new Q()).invert().multiply(q)); b.updateMatrixWorld(true); }
  pose(P) {
    this.reset(); const o = {};
    const hips = this.B.Hips;
    if (P.hx || P.hy || P.hz) { hips.position.add(new V(P.hx || 0, P.hy || 0, P.hz || 0).applyQuaternion(hips.parent.getWorldQuaternion(new Q()).invert()).divide(hips.parent.getWorldScale(new V()))); hips.updateMatrixWorld(true); }
    this.rotW('Hips', Y, (P.yaw || 0) * D); this.rotW('Hips', X, (P.pitch || 0) * D); this.rotW('Hips', Z, (P.roll || 0) * D);
    // 上身：spine [前彎, 扭轉, 側彎]（三節平均），頸頭
    const sp = P.spine || [0, 0, 0];
    for (const n of ['Spine', 'Spine1', 'Spine2']) { const dq = this.B[n].parent.getWorldQuaternion(new Q()).multiply(this.WQ[this.B[n].parent.name.replace(/^mixamorig:?/, '')] ? new Q() : new Q());
      this.rotW(n, this.axisB('Hips', Y), sp[1] / 3 * D); this.rotW(n, this.axisB('Hips', X), sp[0] / 3 * D); this.rotW(n, this.axisB('Hips', Z), sp[2] / 3 * D); }
    const hd = P.head || [0, 0, 0];
    this.rotW('Neck', this.axisB('Spine2', X), hd[0] * 0.4 * D); this.rotW('Head', this.axisB('Spine2', X), hd[0] * 0.6 * D);
    this.rotW('Neck', this.axisB('Spine2', Y), hd[1] * 0.4 * D); this.rotW('Head', this.axisB('Spine2', Y), hd[1] * 0.6 * D); this.rotW('Head', this.axisB('Spine2', Z), (hd[2] || 0) * D);
    // 手臂（胸腔座標）：sw 往前擺、ab 往外張（0＝垂在身側、90＝水平）、el 肘彎、tw 前臂轉、wr 腕屈、wy 腕側偏、sh 聳肩
    for (const s of ['Left', 'Right']) { const A = P[s[0] === 'L' ? 'aL' : 'aR']; if (!A) continue;
      if (A.ik) { this.ikArm(s, A); continue; }      // 12-13 武器軌跡用手部 IK（舊動作不受影響）
      const m = s === 'Left' ? 1 : -1, cq = this.dq('Spine2');
      if (A.sh) this.rotW(s + 'Shoulder', this.axisB('Spine2', Z), m * A.sh * D);
      let up = new V(0, -1, 0).applyAxisAngle(Z, m * (A.ab ?? 10) * D).applyAxisAngle(new V(-1, 0, 0), (A.sw || 0) * D);
      if (A.hz) up.applyAxisAngle(Y, m * A.hz * D);      // 水平內收（往胸前）
      const fwd = new V(0, 0, 1);
      const bendAx = new V().crossVectors(up, fwd); if (bendAx.lengthSq() < 1e-4) bendAx.set(-1, 0, 0); bendAx.normalize();
      if (A.ep) bendAx.applyAxisAngle(up, m * A.ep * D);      // 肘彎方向旋轉（往外／往內）
      const fore = up.clone().applyAxisAngle(bendAx, (A.el || 0) * D);
      this.aimDir(s + 'Arm', s + 'ForeArm', up.applyQuaternion(cq)); this.aimDir(s + 'ForeArm', s + 'Hand', fore.applyQuaternion(cq));
      if (A.tw) this.rotW(s + 'ForeArm', fore.clone().normalize(), m * A.tw * D);
      if (A.wr) this.rotW(s + 'Hand', bendAx.clone().applyQuaternion(cq), A.wr * D);
      if (A.wy) this.rotW(s + 'Hand', fwd.clone().applyQuaternion(cq), m * A.wy * D); }
    // 腳：f＝[dx, dy, dz, 腳掌俯仰（+腳尖往上）, 腳掌偏轉]，相對綁定腳踝（世界）
    for (const s of ['Left', 'Right']) { const T = P[s[0] === 'L' ? 'fL' : 'fR']; if (!T) continue; const L = this.leg[s];
      const hip = this.wp(s + 'UpLeg'), tgt = T.hip ? hip.clone().add(new V(T[0], T[1], T[2]).applyQuaternion(this.dq('Hips'))) : L.foot0.clone().add(new V(T[0], T[1], T[2]));
      const d = Math.min(hip.distanceTo(tgt), (L.a + L.b) * 0.999), dir = tgt.clone().sub(hip).normalize();
      const al = Math.acos(Math.max(-1, Math.min(1, (L.a * L.a + d * d - L.b * L.b) / (2 * L.a * d))));
      const pole = T.hip ? new V(0, 0, 1).applyQuaternion(this.dq('Hips')) : new V(Math.sin((P.yaw || 0) * D + (T[5] || 0) * D), 0, Math.cos((P.yaw || 0) * D + (T[5] || 0) * D));
      const side = new V().crossVectors(dir, pole).normalize(), bend = new V().crossVectors(side, dir).normalize();
      const knee = hip.clone().add(dir.clone().multiplyScalar(L.a * Math.cos(al))).add(bend.multiplyScalar(L.a * Math.sin(al)));
      this.aimDir(s + 'UpLeg', s + 'Leg', knee.clone().sub(hip)); this.aimDir(s + 'Leg', s + 'Foot', hip.clone().add(dir.multiplyScalar(d)).sub(knee));
      const fq = this.WQ[s + 'Foot'].clone(); if (T[4]) fq.premultiply(new Q().setFromAxisAngle(Y, T[4] * D)); if (T[3]) fq.premultiply(new Q().setFromAxisAngle(new V(-1, 0, 0).applyAxisAngle(Y, (T[4] || 0) * D), T[3] * D));
      this.setWorldQ(s + 'Foot', fq); if (T[6]) this.rotW(s + 'ToeBase', new V(1, 0, 0), T[6] * D);
      o[s] = { knee: knee.toArray(), reach: d / (L.a + L.b), foot: this.wp(s + 'Foot').toArray(), toe: this.wp(s + 'ToeBase').toArray() }; }
    // 手指彎（握武器）：g＝0~1
    // 12-03：這個模型手只有拇指和中指骨，食指／無名指／小指沒有骨頭，手指權重又混在一起（拇指尖和中指尖共用頂點），一彎手指皮就被拉成蹼。
    //        所以預設不彎手指（保持模型原本分開的手指）；只有明確設定 P.fingerCurl 才彎。
    if (P.fingerCurl) for (const s of ['Left', 'Right']) { const g = P[s[0] === 'L' ? 'gL' : 'gR'] ?? 0.6; if (!g) continue; const ax = this.axisB(s + 'Hand', X);
      for (const f of ['Index', 'Middle', 'Ring', 'Pinky']) for (let i = 1; i <= 3; i++) this.rotW(s + 'Hand' + f + i, ax, g * (i === 1 ? 55 : 70) * D); }
    return o;
  }
  // 12-13 手部 IK：A＝{ik:1, haz, hel, hr, baz, bel, roll, pa, pb, pc}（度；胸腔座標 X 左、Y 上、Z 前）
  //   手的位置＝兩肩中點往 (haz 方位, hel 仰角) 方向 hr×手臂長；肘往 pole（預設外下後）彎
  //   劍身方向＝(baz, bel)，劍掛在手骨 local +Z（附件旋轉 X 90°）；手指沿前臂，刃口由手骨方向決定
  //   腕部限制：劍身和「垂直前臂的平面」夾角最多 55°，超過就壓回；前臂分擔 60% 扭轉
  ikArm(s, A) {
    const m = s === 'Left' ? 1 : -1, cq = this.dq('Spine2'), cl = (x) => Math.max(-1, Math.min(1, x));
    const sp = (az, el) => new V(Math.sin(az * D) * Math.cos(el * D), Math.sin(el * D), Math.cos(az * D) * Math.cos(el * D));
    const S0 = this.wp(s + 'Arm'), C = this.wp('LeftArm').add(this.wp('RightArm')).multiplyScalar(0.5);
    const la = this.W[s + 'Arm'].distanceTo(this.W[s + 'ForeArm']), lb = this.W[s + 'ForeArm'].distanceTo(this.W[s + 'Hand']), L = la + lb;
    const fq = A.wf ? new Q() : cq;      // wf：手與劍的方位用角色本身的座標（不跟著上身扭轉），設計揮劍軌跡比較直覺
    const T = C.clone().add(sp(A.haz || 0, A.hel || 0).multiplyScalar((A.hr ?? 0.8) * L).applyQuaternion(fq));
    const d = Math.max(0.15 * L, Math.min(S0.distanceTo(T), L * 0.995)), dir = T.clone().sub(S0).normalize();
    const al = Math.acos(cl((la * la + d * d - lb * lb) / (2 * la * d)));
    const pole = new V(A.pa ?? m * 0.6, A.pb ?? -0.7, A.pc ?? -0.35).normalize().applyQuaternion(cq);
    let side = new V().crossVectors(dir, pole); if (side.lengthSq() < 1e-6) side.set(0, 1, 0).cross(dir); side.normalize();
    const bend = new V().crossVectors(side, dir).normalize();
    const E = S0.clone().add(dir.clone().multiplyScalar(la * Math.cos(al))).add(bend.multiplyScalar(la * Math.sin(al))), H = S0.clone().add(dir.clone().multiplyScalar(d));
    this.aimDir(s + 'Arm', s + 'ForeArm', E.clone().sub(S0)); this.aimDir(s + 'ForeArm', s + 'Hand', H.clone().sub(E));
    if (A.baz === undefined) return;
    const Fd = H.clone().sub(E).normalize(); let Bd = sp(A.baz, A.bel || 0).applyQuaternion(fq);
    let bp = Bd.clone().sub(Fd.clone().multiplyScalar(Bd.dot(Fd))); if (bp.lengthSq() < 1e-6) bp = new V(0, 1, 0).applyQuaternion(cq).cross(Fd); bp.normalize();
    const lim = (A.wl ?? 55) * D, ang = Bd.angleTo(bp);
    if (ang > lim) { const ax = new V().crossVectors(bp, Bd).normalize(); Bd = bp.clone().applyAxisAngle(ax, lim); }
    // 手指方向（手骨 local +Y）＝前臂方向扣掉劍身分量（腕屈角＝劍身偏離垂直的角度）；刃口＝local +X＝Y×Z
    const Yd = Fd.clone().sub(Bd.clone().multiplyScalar(Fd.dot(Bd))).normalize(), Xd = new V().crossVectors(Yd, Bd).normalize();
    const Qd = new Q().setFromRotationMatrix(new THREE.Matrix4().makeBasis(Xd, Yd, Bd));
    const hb = this.B[s + 'Hand'], Qc = hb.getWorldQuaternion(new Q()), rel = Qd.clone().multiply(Qc.clone().invert());
    const pr = new V(rel.x, rel.y, rel.z), tw = pr.dot(Fd); let tang = 2 * Math.atan2(tw, rel.w); if (tang > Math.PI) tang -= 2 * Math.PI; if (tang < -Math.PI) tang += 2 * Math.PI;
    this.rotW(s + 'ForeArm', Fd, 0.6 * tang); this.setWorldQ(s + 'Hand', Qd);
    this.ikOut = this.ikOut || {}; this.ikOut[s] = { hand: H.toArray(), blade: Bd.toArray(), wristClamp: ang > lim ? +(ang / D).toFixed(0) : 0 };
  }
  dq(n) { return this.B[n].getWorldQuaternion(new Q()).multiply(this.WQ[n].clone().invert()); }      // 該骨相對綁定的世界旋轉
  axisB(n, ax) { return ax.clone().applyQuaternion(this.dq(n)); }
  run(SC) {
    const n = Math.max(1, Math.round(SC.dur * 30)), dt = SC.dur / n, fr = [];
    let x = 0, z = 0, psi = 0;
    for (let i = 0; i <= n; i++) {
      const t = i === n ? SC.dur : i * SC.dur / n, P = SC.at(t, this);
      if (i) {
        const v = SC.v ? SC.v(t) : 0;
        psi += (SC.w ? SC.w(t) : 0) * dt;
        x += Math.sin(psi) * v * dt;
        z += Math.cos(psi) * v * dt;
      }
      fr.push({ ...P, t, x, z, psi, lift: 0 });
    }
    if (SC.loop !== undefined) fr.loop = SC.loop;
    return fr;
  }
  bake(frames, name) { const names = Object.keys(this.B), tr = {}, times = []; for (const n of names) tr[n] = { q: [], p: [] };
    // 現有的人形片段用名稱區分循環，另允許片段明確指定。
    const loop = frames.loop ?? /(^|_)Idle$|^(Walking_|Running_|Blocking$|2H_Melee_Attack_Spinning$)/.test(name);
    frames.forEach((fr, i) => {
      this.pose(loop && i === frames.length - 1 ? frames[0] : fr);
      times.push(fr.t);
      for (const n of names) { tr[n].q.push(...this.B[n].quaternion.toArray()); tr[n].p.push(...this.B[n].position.toArray()); } });
    const kt = []; for (const n of names) { const bn = this.B[n].name; kt.push(new THREE.QuaternionKeyframeTrack(bn + '.quaternion', times, tr[n].q)); if (n === 'Hips') kt.push(new THREE.VectorKeyframeTrack(bn + '.position', times, tr[n].p)); }
    // 保留雙精度時間，避免末格因單精度捨入而偏離片段長度。
    for (const track of kt) track.times = new Float64Array(times);
    return new THREE.AnimationClip(name, times[times.length - 1], kt); }
}
