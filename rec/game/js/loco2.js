/* loco2 第一階段（岩羊平地直線走＋跑）。規格 img3d/loco2/SPEC_stage1.md；資料 assets/meshy/ibex_gait.json（img3d/loco2/analyze.py 產生）。
   獨立模組：rig.js 只在岩羊 xopt {"loco2":1} 且走跑／待機模式時呼叫 step()。每格從 FK 出發（不沿用上一格解）；腳不滑靠落點錨定。
   座標：模型座標＝gltf scene（analyze.py 的座標）；執行期一律換成世界座標算。 */
let D = null, P = null, T3 = null;
const GAITS = ['fawn_walk01', 'fawn_run01'], IDS = ['LF', 'RF', 'LH', 'RH'], D2R = Math.PI / 180;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x)), lerp = (a, b, t) => a + (b - a) * t;
export function setData(j) { D = j; D._prep = false; }
export const ready = () => !!D;      /* L2：DET 錄影等它（seqI L2READY） */
export function load(url) { if (!P && typeof fetch !== 'undefined') P = fetch(url).then(r => r.json()).then(setData).catch(e => console.warn('[loco2] 載入失敗', e && e.message)); return P; }
const crv = (a, x) => { const n = a.length - 1, f = clamp(x, 0, 1) * n, i = Math.min(n - 1, Math.floor(f)); return lerp(a[i], a[i + 1], f - i); };      /* 擺盪／撐地曲線（u∈[0,1]） */
const cyc = (a, ph) => { const n = a.length, f = (((ph % 1) + 1) % 1) * n, i = Math.floor(f) % n; return lerp(a[i], a[(i + 1) % n], f - i); };      /* 60 格循環曲線 */
function prep() {      /* 每個中間關節的「彎曲軸」與模板全週期角度範圍（走跑兩段合併）：r_i＝q_i·q_mean⁻¹ 的主旋轉軸 */
  const { Quaternion: Q, Vector3: V } = T3; D.bi = {}; D.bones.forEach((n, i) => { D.bi[n] = i; });
  for (const c of GAITS) { const C = D.clips[c]; for (const L of IDS) { const o = (D.contactOverride && D.contactOverride[c] && D.contactOverride[c][L]) || null, f = C.feet[L]; if (o) { f.strike = o[0]; f.lift = o[1]; f.duty = ((o[1] - o[0]) % 1 + 1) % 1; } } }
  /* L4：撐地錨點＝模板蹄在整段撐地期間（原生速度）世界位置的平均（相對 strike 時的身體）。Meshy 前蹄撐地本身前後滑 ±5～9cm，用 strike 瞬間位置當錨點＝撐地後半 FK 跑到錨點前方 9～11cm、前腳搆不到而浮起 */
  for (const c of GAITS) { const C = D.clips[c], n = C.n || 60; for (const L of IDS) { const f = C.feet[L], i0 = Math.round(f.strike * n), m = Math.max(1, Math.round(f.duty * n)); let sz = 0, sx = 0;
    for (let k = 0; k <= m; k++) { const i = (i0 + k) % n; sz += f.z[i] + C.nativeSpeed * (k / n) * C.T; sx += f.x[i]; } f.zA = sz / (m + 1); f.xA = sx / (m + 1); } }
  D.lim = {};
  for (const L of IDS) for (const nm of D.legs[L].mids) { const j = D.bi[nm], qs = []; for (const c of GAITS) for (const q of D.clips[c].q) qs.push(new Q(q[4 * j], q[4 * j + 1], q[4 * j + 2], q[4 * j + 3]));
    const m = new Q(0, 0, 0, 0); for (const q of qs) { const s = (m.x * q.x + m.y * q.y + m.z * q.z + m.w * q.w) < 0 ? -1 : 1; m.x += s * q.x; m.y += s * q.y; m.z += s * q.z; m.w += s * q.w; } m.normalize();
    const mi = m.clone().invert(), ax = new V(); for (const q of qs) { const r = q.clone().multiply(mi); if (r.w < 0) { r.x = -r.x; r.y = -r.y; r.z = -r.z; r.w = -r.w; } const v = new V(r.x, r.y, r.z), s = v.length(); if (s > 1e-6) { v.multiplyScalar(2 * Math.atan2(s, r.w) / s); if (v.dot(ax) < 0) v.negate(); ax.add(v); } }
    if (ax.lengthSq() < 1e-12) ax.set(1, 0, 0); ax.normalize(); let lo = 1e9, hi = -1e9; for (const q of qs) { const a = twist(q.clone().multiply(mi), ax); lo = Math.min(lo, a); hi = Math.max(hi, a); }
    D.lim[nm] = { mi, ax, lo: lo - 15 * D2R, hi: hi + 15 * D2R }; }
  D._prep = true; }
function twist(r, ax) { const p = r.x * ax.x + r.y * ax.y + r.z * ax.z; return 2 * Math.atan2(p, r.w); }      /* r 繞 ax 的扭轉角 */
function sampleQ(C, ph, j, out) { const n = C.n, f = (((ph % 1) + 1) % 1) * n, i0 = Math.floor(f) % n, i1 = (i0 + 1) % n, a = C.q[i0], b = C.q[i1], k = 4 * j; out.set(a[k], a[k + 1], a[k + 2], a[k + 3]); const t = new T3.Quaternion(b[k], b[k + 1], b[k + 2], b[k + 3]); return out.slerp(t, f - Math.floor(f)); }

export function step(A, mode, dt) {
  T3 = A.THREE; const { Vector3: V, Quaternion: Q } = T3, { FKB, root, model, stage, ctl } = A, gAt = A.gAt || (() => 0), O = A.opt || {};
  if (!D) { load(A.url || 'assets/meshy/ibex_gait.json'); return false; } if (!D._prep) prep();
  if (mode !== 'loco' && mode !== 'idle') { if (ctl.l2) ctl.l2.on = false; return false; }
  const C = ctl.l2 || (ctl.l2 = {}), fresh = !C.on; C.on = true;
  if (C.tp0) for (const id in C.tp0) FKB[D.legs[id].top].position.copy(C.tp0[id]);      /* L4：肩胛滑移每格從原位置起算 */
  const gW = p => { const l = stage.worldToLocal(p.clone()); return stage.localToWorld(V ? new V(l.x, gAt(l), l.z) : null).y; };      /* 世界點下的地面世界高 */
  /* ---- 輸入：實際速度（root 世界位移）、yaw、角速度 ---- */
  root.updateMatrixWorld(true); const rw = root.getWorldPosition(new V()), qW = root.getWorldQuaternion(new Q()), fv = new V(0, 0, 1).applyQuaternion(qW), yaw = Math.atan2(fv.x, fv.z);
  if (fresh || !C.pw) { C.pw = rw.clone(); C.vel = new V(); C.yaw = yaw; C.om = 0; C.Ph = 0; C.g = null; C.gw = null; C.wi = 1; C.it = 0; C.L = {}; C.early = 0; C.stop = true; C.ns = 0; }
  if (dt > 0) { const vi = rw.clone().sub(C.pw).divideScalar(dt); vi.y = 0; C.vel.lerp(vi, Math.min(1, dt / (O.vT ?? 0.1))); let dy = yaw - C.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); C.om = lerp(C.om, dy / dt, Math.min(1, dt / 0.15)); }
  C.pw.copy(rw); C.yaw = yaw; const v = C.vel.length();
  /* L9：Johansen 7.5 解耦腿週期 park／unpark（O.pk 0＝回 L8 舊停步：降速切 walk＋停步壓縮擺盪＋收腳；新邏輯一律搜「L9」） */
  const PK = (O.pk ?? 1) > 0, L10 = PK && (O.l10 ?? 1) > 0; if (PK) { if (fresh || C.ac == null) { C.ac = 0; C.v0 = v; C.dc = false; C.wk = false; C.vh = []; C.sW = null; } if (dt > 0) { if (L10 && (O.l10A ?? 1)) { (C.vh || (C.vh = [])).push([v, dt]); if (C.vh.length > 4) C.vh.shift(); const n_ = C.vh.length - 1; if (n_ > 0) { let td = 0; for (let k = 1; k <= n_; k++) td += C.vh[k][1]; C.ac = (v - C.vh[0][0]) / td; } } else C.ac = lerp(C.ac, (v - C.v0) / dt, Math.min(1, dt / (O.pkAT ?? 0.1))); }      /* L10-2：減速判定改用最近 3 格速度斜率（舊＝差分 0.1s 平滑，晚 2～3 格成立；O.l10A 0＝回舊） */ C.v0 = v; C.nP = IDS.filter(i => C.L[i] && C.L[i].pk).length; }
  /* ---- 姿勢座標：root 只留 yaw（俯仰側滾照模板）；模型單位→世界 ---- */
  const e = new T3.Euler().setFromQuaternion(root.quaternion, 'YXZ'); root.quaternion.setFromAxisAngle(new V(0, 1, 0), e.y); root.updateMatrixWorld(true);
  const mw = new V().setFromMatrixScale(model.matrixWorld).x, cW = GAITS.map(n => D.clips[n]), nat = cW.map(c => c.nativeSpeed * mw), D0 = cW.map(c => c.cycleDistance * mw);
  /* ---- 步態選擇（遲滯）、步幅縮放 s、週期 T、相位 ---- */
  const vsw = Math.sqrt(nat[0] * nat[1]); if (fresh) C.gP = null; if (C.g == null) C.g = v > vsw ? 1 : 0;
  let pkStart = false; if (PK) { const aT = (O.pkA ?? 0.6) * mw, vS = O.vs ?? 0.15 * nat[0], upA = C.ac > aT * 0.5 && v > 1e-3;      /* L9：dc＝減速到停（加速度 <−aT 且預計 pkS 秒內停，或已低於 vS）；加速度轉正就離開 */
    if (!C.dc && !upA && ((C.ac < -aT && v < -C.ac * (O.pkS ?? 1.0)) || v < vS)) C.dc = true; else if (C.dc && upA) C.dc = false; if (C.dc) { C.dcL = C.it; if (L10 && (O.l10K ?? 1)) C.wk = false; }      /* L10-1b：又進停步段＝起步段作廢（舊＝wk 留著，下次離開停步段不走完整起步、相位沒重選） */
    const Tw = cW[0].T, Lw = (v + Math.max(0, C.ac) * Tw / 2) * Tw; const stC = (C.nP > 0 || (L10 && C.it - (C.dcL ?? -9) < 0.6 && v < 0.5 * nat[0])) && !C.wk && !C.dc && Lw > (O.pkL ?? 0.15) * D.legs.LF.len * mw;      /* L10-1b：起步條件也含「剛離開停步段（0.6s 內）」（慢挪時四腳都被放開 nP 0，舊＝不走起步流程） */
    if (!stC) C.sW = null; const wt = L10 && stC && IDS.some(i => C.L[i] && C.L[i].fly && !C.L[i].settle) && C.it - (C.sW ?? C.it) < (O.l10W ?? 0.25); if (wt && C.sW == null) C.sW = C.it;      /* L10-1b：起步時有腳在空中＝先等它落到 idle 站位（擺盪壓到 ≤0.2s；最多等 0.25s），四腳著地才全 park、重選相位 */
    if (stC && !wt) { C.sW = null; pkStart = true; C.g = 0; C.wk = true;      /* L9-2：有腿 park 就算起步（舊＝四腳都 park 才算；雲端直線走開頭兩腳先被 far 放掉→沒進起步、RF 卡 15 格、LF 拖 44cm） */
      if (C.nP < 4 && (O.pkA4 ?? 1) && IDS.every(i => C.L[i] && C.L[i].a && !C.L[i].fly)) { for (const i of IDS) if (!C.L[i].pk) { C.L[i].pk = true; C.L[i].pph = ((C.Ph % 1) + 1) % 1;      /* L10：舊＝用到還沒宣告的 ph（TDZ 例外），這條路以前沒走到過 */ C.L[i].pgw = C.gw; C.L[i].pkP = rw.clone(); C.L[i].pkY = yaw; } C.nP = 4; }      /* L9-3：起步時四腳都在地上＝全部當 park，走完整起步（相位重選）；雲端直線走開頭停著時 LF/LH 已被放開、沒重選相位，LF 落後 30cm 拖地 */
      if (C.nP === 4) {      /* L9 起步：一律先進 walk 時鐘；相位選「各腳從現在到可抬腳的撐地時間」最大值最小的 */
      const Gw = cW[0]; let best = 0, bc = 1e9; for (let k = 0; k < 60; k++) { const p0 = k / 60; let mx = 0; for (const id of IDS) { const f = Gw.feet[id], lt = (((p0 - f.strike) % 1) + 1) % 1, md = f.duty / 2; const rem = (O.pkU ?? 0) ? (lt < md ? f.duty - lt : 1 - lt + f.duty) : (lt < f.duty ? f.duty - lt : 1 - lt + f.duty); mx = Math.max(mx, rem); } if (mx < bc - 1e-9) { bc = mx; best = p0; } }
      C.Ph = Math.floor(C.Ph) + 1 + best; } } }
  if (!(PK && (C.dc || C.nP > 0 || C.wk))) { if (C.g === 0 && v > vsw * 1.1) C.g = 1; else if (C.g === 1 && v < vsw * 0.9) C.g = 0; }      /* L9：停步／起步段不切換步態（舊＝隨時依速度遲滯切換） */
  if (C.gw == null) C.gw = C.g; C.gw = clamp(C.gw + (C.g - C.gw > 0 ? 1 : -1) * dt / 0.25, Math.min(C.g, C.gw), Math.max(C.g, C.gw));
  if (C.gP != null && C.gP !== C.g) C.gsT = C.it; C.gP = C.g; if (C.gsT == null) C.gsT = -9; const g = C.g, G = cW[g], T0 = G.T, vStop = O.vs ?? 0.15 * nat[0], vGo = O.vg ?? 0.25 * nat[0];
  if (PK) C.stop = C.nP === 4 && !pkStart; else if (C.stop && v > vGo) C.stop = false; else if (!C.stop && v < vStop) C.stop = true;
  let s = 1, T = T0; if (PK && (C.dc || C.nP > 0 || C.wk)) { s = clamp(v * T0 / D0[g], O.pkSm ?? 0.3, O.sMax ?? 1.25); T = v > 1e-4 ? Math.min(T0, s * D0[g] / v) : T0; }      /* L9：停步／起步段週期固定 T0、步幅隨速度縮（s 下限 0.3） */ else if (!C.stop) { s = clamp(v * T0 / D0[g], O.sMin ?? 0.75, O.sMax ?? 1.25); T = Math.min(s * D0[g] / Math.max(v, 1e-4), (O.tM ?? 1.5) * T0); }      /* 速度低於最小步幅時週期最多拉到 1.5×T0（v1 i02 減速段 T 拉到 4.9 秒、後腳懸空好幾秒） */ else { s = O.sMin ?? 0.75; }
  const anyFly = IDS.some(id => C.L[id] && C.L[id].fly && !C.L[id].settle), anySet = IDS.some(id => C.L[id] && C.L[id].fly && C.L[id].settle);      /* 收腳步不推相位、不退 idle */
  if (PK ? !C.stop : (!C.stop || anyFly)) C.Ph += dt / T;      /* 停步：腳都落地才凍結相位 */
  if (PK) { C.wi = clamp(lerp(C.wi, C.nP / 4, Math.min(1, dt / (C.nP === 4 ? (O.pkW4 ?? 0.07) : (O.pkW ?? 0.15)))), 0, 1); if (C.nP === 4 && C.wi > 0.995) C.wi = 1; }      /* L9：停步權重 w＝已 park 腿數/4（0.15s 平滑；四腳都 park 後 0.2s 內→1） */ else C.wi = clamp(C.wi + (C.stop && !anyFly ? 1 : -1) * dt / 0.3, 0, 1); C.it += dt;
  if (PK && C.wk && C.nP === 0 && !C.dc && !pkStart) C.wk = false;      /* L9：腿都放開＝起步段結束 */
  C.Ln = 0; if (PK) { const a = C.ac; C.Ln = C.dc ? (a < -1e-3 ? (T < v / -a ? v * T + 0.5 * a * T * T : v * v / (-2 * a)) : v * T) : (v + Math.max(0, a) * T / 2) * T; }      /* L9：下一步預測步長（身體一週期位移） */
  const ph = ((C.Ph % 1) + 1) % 1;
  /* L3（成員）：idle02 有自己的高度校正 rootY 時用它（舊＝rootY_raw−walk.groundBody；備份 /tmp/lk/loco2_L3_0.js） */
  /* ---- L3-1 套 FK（walk/run 交叉淡化＋idle02） ---- */
  const kbT = PK && (C.dc || C.nP > 0 || C.wk) && (O.pkB ?? 1) ? clamp((s - (O.pkSm ?? 0.3)) / (1 - (O.pkSm ?? 0.3)), 0, 1) : 1; C.kb = C.kb == null || fresh ? kbT : lerp(C.kb, kbT, Math.min(1, dt / (O.pkBT ?? 0.1))); if (Math.abs(C.kb - kbT) < 1e-3) C.kb = kbT; const kb = C.kb, cyB = (a, p) => { if (kb >= 1) return cyc(a, p); const m = a.mn ?? (a.mn = a.reduce((x, y) => x + y, 0) / a.length); return m + (cyc(a, p) - m) * kb; };      /* L9：停步／起步段身體上下起伏隨步幅縮（s 0.3→0 起伏；O.pkB 0＝關） */
  const wB = PK && kb < 1 ? Math.max(C.wi, 1 - kb) : C.wi;      /* L9-2：身體 idle 權重 */
  const qa = new Q(), qb = new Q(), qi = new Q(), CI = D.clips.fawn_idle02, phI = (C.it / CI.T) % 1;
  if (!D.bl) { D.bl = {}; for (const id of IDS) for (const n of [D.legs[id].top, ...D.legs[id].mids, D.legs[id].hoof]) D.bl[n] = id; }
  D.bones.forEach((nm, j) => { const b = FKB[nm]; if (!b) return; const Lp = PK && D.bl[nm] && C.L[D.bl[nm]] && C.L[D.bl[nm]].pk ? C.L[D.bl[nm]] : null, ph_ = Lp ? Lp.pph : ph, gw_ = Lp ? Lp.pgw : C.gw;      /* L9：park 的腿 FK 停在自己 park 那一刻的相位 */
    sampleQ(cW[0], ph_, j, qa); if (gw_ > 0) qa.slerp(sampleQ(cW[1], ph_, j, qb), gw_); const wB_ = Lp || D.bl[nm] ? C.wi : wB; if (wB_ > 0) qa.slerp(sampleQ(CI, phI, j, qi), wB_); b.quaternion.copy(qa); });      /* L9-2：身體（非腿）骨頭 idle 權重 wB＝max(w, 1−kb)：速度慢到步幅下限時身體先回 idle（雲端 i02 停步 RF 還在踏最後一步時，身體照跑步相位抬前身、park 的 LF 搆不到浮 7cm） */
  const rY = lerp(lerp(cyB(cW[0].rootY, ph), cyB(cW[1].rootY, ph), C.gw), (CI.rootY ? cyc(CI.rootY, phI) : cyc(CI.rootY_raw, phI) - cW[0].groundBody), wB);
  /* ---- L3-2 身體高度＝支撐地面加權平均＋模板上下 ---- */
  let sw = 0, sg = 0; for (const id of IDS) { const Ls = C.L[id]; if (!Ls || !Ls.a) continue; const f = G.feet[id], lt = (((ph - f.strike) % 1) + 1) % 1, w = (Math.cos(2 * Math.PI * lt) + 1) / 2 + 0.05; sw += w; sg += w * Ls.a.y; }
  const gRoot = sw > 0 ? sg / sw : gW(rw); const rl = stage.worldToLocal(new V(rw.x, gRoot, rw.z)); root.position.y = root.parent ? root.parent.worldToLocal(stage.localToWorld(rl.clone())).y : rl.y; root.updateMatrixWorld(true);
  const RB = FKB.root, rr = D.rootRest, gM = model.worldToLocal(new V(rw.x, gRoot, rw.z)).y, rT = model.localToWorld(new V(rr[0], gM + rY, rr[2]));
  RB.position.copy(RB.parent.worldToLocal(rT.clone())); model.updateMatrixWorld(true);
  const FKq = {}; D.bones.forEach(nm => { if (FKB[nm]) FKq[nm] = FKB[nm].quaternion.clone(); });
  /* ---- 世界方向 ---- */
  const mq = model.getWorldQuaternion(new Q()), fwd = new V(0, 0, 1).applyQuaternion(mq).setY(0).normalize(), rgt = new V(1, 0, 0).applyQuaternion(mq).setY(0).normalize(), up = new V(0, 1, 0);
  const soleW = (id, pt) => FKB[D.legs[id].hoof].localToWorld(new V(...D.legs[id].sole[pt]));
  const predict = (id, tau, sc, old) => {      /* 預測落點：預測身體位姿 × stancePos_strike（前後相對撐地中心乘 s） */
    const f = G.feet[id], am = !old && (O.aMean ?? 1) && f.zA != null, zs = am ? f.zA : f.stancePos.strike[1], zl = f.stancePos.lift[1], zc = (f.stancePos.strike[1] + zl) / 2, p = model.localToWorld(new V(am ? f.xA : f.stancePos.strike[0], gM, zc + (zs - zc) * sc))      /* L4：舊＝stancePos.strike（strike 瞬間位置）、xc 一樣 */.sub(rw).setY(0);
    const om = C.om, dA = om * tau, vv = C.vel.clone(); let d; if (Math.abs(om) > 1e-3) { const ch = 2 * (vv.length() / om) * Math.sin(dA / 2), a = dA / 2; d = new V(vv.x * Math.cos(a) + vv.z * Math.sin(a), 0, -vv.x * Math.sin(a) + vv.z * Math.cos(a)).normalize().multiplyScalar(Math.abs(ch)); } else d = vv.multiplyScalar(tau);
    const c = Math.cos(dA), sn = Math.sin(dA), q = new V(p.x * c + p.z * sn, 0, -p.x * sn + p.z * c), o = rw.clone().add(d).add(q); o.y = gW(o); return o; };
  const Sp = rw.clone(); if (PK && C.dc && v > 1e-3) Sp.add(C.vel.clone().normalize().multiplyScalar(Math.min(O.pkR ?? 3, C.ac < -1e-3 ? v * v / (-2 * C.ac) : v * 0.3)));      /* L9：預測停下位置 */
  const idleT = id => { const fw = cW[0].feet, pr = id[1] === 'F' ? ['LF', 'RF'] : ['LH', 'RH'], z = pr.reduce((a, k) => a + (fw[k].stancePos.strike[1] + fw[k].stancePos.lift[1]) / 2, 0) / 2, p = model.localToWorld(new V(fw[id].stancePos.strike[0], gM, z)).sub(rw).setY(0).add(Sp); p.y = gW(p); return p; };      /* L9：idle 站位＝walk 撐地中點（左右平均）×停下時身體 */
  /* ---- L2 每腳狀態機 ---- */
  const tgt = {}, D_ = ctl.gTd = { l2: [g, +ph.toFixed(3), +v.toFixed(3), +s.toFixed(3), +T.toFixed(3), +C.gw.toFixed(2), +C.wi.toFixed(2), +mw.toFixed(4)], st: [], ev: [], res: [], sp: [], so: [], dq: [], ofs: [] };
  /* L2 第二輪：目標＝FK 蹄位置＋偏移（「最小改動」）。撐地：水平釘在錨點、垂直保留 FK 離地（扣該腳剛體校正殘差 footCorr、不入地）；
     擺盪：FK 蹄軌跡＋偏移（起點偏移＝舊錨點−FK 抬腳點 → 終點偏移＝預測落點(s)−預測落點(1)，用 z(u) 過渡）＋越地弧。原生速度時偏移≈0＝恆等。 */
  const gR = gRoot, fcB = id => lerp(cW[0].feet[id].footCorr || 0, cW[1].feet[id].footCorr || 0, C.gw) * mw;
  /* L2 停步收腳：停下、idle 淡入完、四腳都著地後，錨點離 idle FK 蹄位置 >6cm 的腳一次只收一隻（最遠的先），0.35 秒、抬 5cm，落在 FK 位置 */
  let setId = null; if (!PK && C.stop && C.wi >= (O.setW ?? 0) &&      /* L6：停步收腳提早（四腳都落地就開始；舊 0.9＝前腳錨點遠、肢帶頂上限 0.3 秒以上） */ !anyFly && !anySet && IDS.every(i => C.L[i] && C.L[i].a)) { let dm = (O.setD ?? 0.06) * mw; for (const id of IDS) { const m = soleW(id, 'toe').add(soleW(id, 'heel')).multiplyScalar(0.5), d = Math.hypot(C.L[id].a.x - m.x, C.L[id].a.z - m.z); if (d > dm) { dm = d; setId = id; } } }
  for (const id of IDS) {
    const f = G.feet[id], Ls = C.L[id] || (C.L[id] = { a: null, fly: false }), lt = (((ph - f.strike) % 1) + 1) % 1, inSt = lt < f.duty, PhS = () => C.Ph + (((f.strike - ph) % 1) + 1) % 1;
    const fm = soleW(id, 'toe').add(soleW(id, 'heel')).multiplyScalar(0.5), fy = Math.min(soleW(id, 'toe').y, soleW(id, 'heel').y, soleW(id, 'low').y), hRel = Math.max(0, fy - gR - fcB(id));
    if (!Ls.a) { Ls.a = new V(fm.x, gW(fm), fm.z); Ls.fly = false; if (PK && v < vGo) { Ls.pk = true; Ls.pph = ph; Ls.pgw = C.gw; Ls.pkP = rw.clone(); Ls.pkY = yaw; } }      /* L9：站著出生＝四腳 park */      /* 初始：FK 蹄位置投到地面當錨點 */
    let ev = 0;
    if (!Ls.fly) { const top = FKB[D.legs[id].top].getWorldPosition(new V()).add(new V(0, (C.off && C.off[id[1]]) || 0, 0)), dA = top.distanceTo(Ls.a), dF = top.distanceTo(new V(fm.x, fy, fm.z)), far = dA > Math.max(0.98 * D.legs[id].len * mw, dF + (O.farD ?? 0.04) * D.legs[id].len * mw);      /* L6：比 FK 多伸 2%→4% 腿長才提前抬（雲端逃跑 RF 每步在撐地 55% 時多伸 2.4～3.0% 被抬掉＝每秒 1.7 次；O.farD .02＝回舊） */      /* 比 FK 自己多伸 2% 腿長以上才算太遠（模板本身就到 .97～.99） */
      if (PK) { const thrL = (O.pkL ?? 0.15) * D.legs[id].len * mw, md = f.duty / 2;
        if (Ls.pk && (far || (C.dc && Ls.pkP && (Math.hypot(rw.x - Ls.pkP.x, rw.z - Ls.pkP.z) > (O.pkRs ?? 1.0) * thrL || Math.abs(Math.atan2(Math.sin(yaw - (Ls.pkY ?? yaw)), Math.cos(yaw - (Ls.pkY ?? yaw)))) > (O.pkRy ?? 20) * D2R)))) { Ls.pk = false; Ls.fl = true; ev = 3; }      /* L9-2：park 之後身體又挪動 >1 門檻（減速段身體慢慢挪）或搆不到 → 放開並立刻踏一步到 idle 站位（舊＝只有 far，拖到搆不到才放） */
        else if (Ls.pk) { if ((!C.dc && C.sW == null && C.Ln > thrL && ((O.pkU ?? 0) ? (lt >= md && lt < f.duty && Ls.plt != null && (Ls.plt < md || Ls.plt > lt)) : inSt))) { Ls.pk = false; ev = 3; } }      /* L9 unpark：would-be 週期進撐地窗（O.pkU 1＝論文嚴格版：經過 stance time）；搆不到（far）立刻放 */
        else if (C.dc && C.Ln < thrL) { const cross = inSt && lt >= md && !(Ls.plt != null && Ls.plt >= md && Ls.plt < f.duty && Ls.plt <= lt), It = idleT(id), dI = Math.hypot(Ls.a.x - It.x, Ls.a.z - It.z);
          if (cross || (!inSt && (O.pkE ?? 1) && dI < (O.pkEd ?? 0.5) * thrL)) { Ls.pk = true; Ls.pph = ph; Ls.pgw = C.gw; Ls.pkP = rw.clone(); Ls.pkY = yaw; ev = 4; } } }      /* L9 park：走到自己的 stance time（撐地中點）停轉；要抬腳時已在 idle 站位附近（<0.5 門檻）就直接停，不踏碎步 */
      if (L10 && (O.l10C ?? 1) && !Ls.fl && v < (O.l10Cx ?? 1.5) * nat[0] && (C.dc || C.nP > 0 || C.wk || C.it - (C.sgL ?? -9) < (O.l10Ht ?? 0.4)) && C.sW == null) { const sp_ = f.stancePos, zs = sp_.strike[1], zc = (zs + sp_.lift[1]) / 2, zr = Ls.pk ? zc : zc + s * (zs + (sp_.lift[1] - zs) * clamp(lt / f.duty, 0, 1) - zc), ref = model.localToWorld(new V(sp_.strike[0], gM, zr)), lag = ref.sub(Ls.a).setY(0).dot(fwd), lg_ = (D_.lg || (D_.lg = [0, 0, 0, 0]))[IDS.indexOf(id)] = +(lag / (D.legs[id].len * mw)).toFixed(2), dg = { LF: 'RH', RF: 'LH', LH: 'RF', RH: 'LF' }[id];
        if (lag > (O.l10L ?? 0.25) * D.legs[id].len * mw && (lag > (O.l10Le ?? 0.4) * D.legs[id].len * mw ||      /* L10-1d：落後 >0.4 腿長＝快搆不到，不等對角腳（避免拖成貼地拖／撐地浮） */ !IDS.some(i => i !== id && C.L[i] && (C.L[i].cu || ((O.l10C1 ?? 1) && v < (O.l10Cv ?? 1) * nat[0] && C.L[i].fly))) && !(C.L[dg] && C.L[dg].fly))) { Ls.pk = false; Ls.fl = true; Ls.cu = true; ev = 5; } }      /* L10-1c 追步：parked／撐地腳錨點落後站位（park＝撐地中點；撐地＝s 縮放後此刻應在位置）>0.25 腿長就立刻踏一步；一次一隻、對角腳要在地上 */
      const wantLift = !Ls.pk && !(L10 && C.sW != null && !Ls.fl) && !(L10 && (O.l10B ?? 0) && !Ls.fl && IDS.some(i => i !== id && C.L[i] && C.L[i].cu && C.L[i].fly)) &&      /* L10：追步在空中時其他腳先不抬（一次一隻） */ (Ls.fl || (!inSt && !C.stop) || (far && !C.stop && lt / f.duty < (O.farU ?? 0.8)));      /* L4：撐地最後 20% 不再提前抬（雲端/本機 run 每步前腳都只早 1 格抬＝每秒 3.5 次；舊＝撐地全程都可提前） */
      Ls.plt = lt; if (id === setId) { Ls.fly = true; Ls.cmp = 1; Ls.settle = true; Ls.p0 = Ls.a.clone(); Ls.o0 = Ls.a.clone().sub(fm).setY(0); Ls.P0 = C.it; Ls.P1 = C.it + (O.setT ?? 0.35); Ls.o1 = null; }
      else if (wantLift && (Ls.fl || Ls.jl == null || C.Ph - Ls.jl > 0.05)) { Ls.fl = false; Ls.fly = true; Ls.cmp = 0; Ls.settle = false; Ls.p0 = Ls.a.clone(); Ls.o0 = Ls.a.clone().sub(fm).setY(0); Ls.P0 = C.Ph; Ls.P1 = PhS(); if (Ls.P1 - Ls.P0 < 0.05) Ls.P1 += 1; if (L10 && (O.l10F ?? 1) && C.wk && inSt && far && !Ls.fl) Ls.cu = true; if (Ls.cu) { Ls.P0 = C.it; Ls.P1 = C.it + (O.l10St ?? 0.3); }      /* L10：追步用秒計（不受步態切換／T 變動影響） */      /* L10：起步段中「搆不到提前抬」也當追步（舊＝落點排到下一個 strike，擺盪最長 1 秒＝拖／懸空） */ Ls.o1 = null; Ls.land = null;      /* L10-1c：追步＝一個正常擺盪時間 */ if (inSt && far) { C.early++; ev = 1; (C.elog || (C.elog = [])).push([+C.it.toFixed(2), id, +(lt / f.duty).toFixed(2), +(dA / (D.legs[id].len * mw)).toFixed(3), +(dF / (D.legs[id].len * mw)).toFixed(3)]); if (C.elog.length > 12) C.elog.shift(); } } }      /* L6 探針：提前抬 [時間, 腳, 撐地進度, 肩/髖→錨點(腿長倍), →FK蹄] */
    if (!PK && Ls.fly && C.stop && !Ls.cmp) { const u0 = clamp((C.Ph - Ls.P0) / (Ls.P1 - Ls.P0), 0, 0.95), P1 = Math.max(C.Ph + 0.02, Math.min(Ls.P1, C.Ph + (O.stT ?? 0.3) * (1 - u0) / T));      /* L3：P1 至少在現在之後（舊＝Math.min(Ls.P1, …)，Ls.P1 已過時 P0 跑到 Ph 之後） */ Ls.P0 = C.Ph - u0 / (1 - u0) * (P1 - C.Ph); Ls.P1 = P1; Ls.cmp = 1; }      /* 停步：剩下的擺盪壓到 ≤0.3 秒內落地 */
    if (Ls.fly && !Ls.settle && !Ls.cu && Ls.P1 <= Ls.P0 + 1e-4) { Ls.P0 = C.Ph - 0.5; Ls.P1 = C.Ph + 0.05; }      /* L3：停步壓縮時 Ls.P1 已過 → P0>Ph、P1<P0，u 隨相位變小、永遠不落地（雲端 i01 RF） */
    if (Ls.fly && !Ls.settle && !Ls.cu && !C.stop) { if (Ls.P1 - C.Ph > 1) Ls.P1 = C.Ph + Math.min(1, ((Ls.P1 - C.Ph) % 1) || 0.1); if (C.Ph - Ls.P0 > 1) Ls.P0 = C.Ph - 0.5; }      /* L3：雲端 i01 RF 停步→起步後一直懸空（P0/P1 卡在一個週期外，u 不到 1）；擺盪剩餘與已過都夾在 1 週期內 */
    if (L10 && C.sW != null && Ls.fly && !Ls.settle && !Ls.cu && !Ls.cmpW) { const u0 = clamp((C.Ph - Ls.P0) / (Ls.P1 - Ls.P0), 0, 0.95), P1 = Math.max(C.Ph + 0.02, Math.min(Ls.P1, C.Ph + (O.l10Wt ?? 0.2) * (1 - u0) / T)); Ls.P0 = C.Ph - u0 / (1 - u0) * (P1 - C.Ph); Ls.P1 = P1; Ls.cmpW = true; }      /* L10-1b：起步等待中，空中的腳剩下擺盪壓到 ≤0.2s */
    if (Ls.fly) { const u = clamp((((Ls.settle || Ls.cu) ? C.it : C.Ph) - Ls.P0) / (Ls.P1 - Ls.P0), 0, 1), tau = Math.max(0, Ls.cu ? Ls.P1 - C.it : (Ls.P1 - C.Ph) * T); if (!C.stop) Ls.sc0 = s * (Ls.pull || 1); const sc = C.stop ? ((O.stO ?? 0) ? 1 : (Ls.sc0 || 1)) : s * (Ls.pull || 1), Pn = predict(id, tau, sc), o1 = Pn.clone().sub(predict(id, tau, 1, 1)).setY(0);
      if ((O.lrc ?? 0) > 0 && !Ls.settle) { const tp = FKB[D.legs[id].top].getWorldPosition(new V()).add(C.vel.clone().multiplyScalar(tau)); tp.y += (C.off && C.off[id[1]]) || 0;      /* L6：落點搆得到才落（預設關：本機試 .98 前腳撐地浮變 10cm、提前抬增加；預測著地時肩/髖到落點 > lrc×可達長度就沿水平往肩/髖拉回；雲端走路 LF 著地 rch .96 把前肢帶拉到上限）；O.lrc 0＝關 */
        const Lr = (O.lrc ?? 0.98) * (id[1] === 'F' ? (O.reachF ?? 0.96) * Math.min(D.legs.LF.len, D.legs.RF.len) : (O.reach ?? 0.95) * D.legs[id].len) * mw, dy = tp.y - Pn.y, hx = Pn.x - tp.x, hz = Pn.z - tp.z, dh = Math.hypot(hx, hz), dM = Math.sqrt(Math.max(0, Lr * Lr - dy * dy));
        if (dh > dM && dh > 1e-6) { const k = (dh - dM) / dh; Pn.x -= hx * k; Pn.z -= hz * k; Pn.y = gW(Pn); o1.x -= hx * k; o1.z -= hz * k; } }      /* L6：停步不再把落點偏移歸零（走完當前步；舊＝C.stop 時 sc 1、o1 0，O.stO 1＝回舊） */      /* L4：終點偏移＝新落點（撐地平均位置、s 縮放）−FK strike 位置（舊＝兩者都用 strike 位置，s=1 時偏移 0） */
      if (C.stop && (O.stO ?? 0)) o1.set(0, 0, 0);
      if (PK && C.dc && !Ls.settle) { const It = idleT(id); if (It.clone().sub(Pn).dot(fwd) < 0) { const P1n = predict(id, tau, 1, 1); Pn.copy(It); o1.copy(It).sub(P1n).setY(0); } }      /* L9：減速中落點不超過「停下時身體的 idle 站位」（最後一步改成 idle 站位） */
      if (L10 && !Ls.settle && (Ls.cmpW || Ls.cu)) { const P1n = predict(id, tau, 1, 1); if (Ls.cmpW) Pn.copy(idleT(id)); else Pn.copy(predict(id, tau, 0)); o1.copy(Pn).sub(P1n).setY(0); }      /* L10：等待落地＝idle 站位；追步＝落地時身體的撐地中點 */
      Ls.o1 = Ls.o1 ? Ls.o1.lerp(o1, clamp(1 - 0.9 * u, 0.1, 1)) : o1;      /* 越接近落地平滑越強 */
      const zu = clamp(crv(f.swing.z, u), 0, 1), oz = Ls.o0.clone().lerp(Ls.o1, zu), p = fm.clone().add(oz); p.y = 0;
      const lg = gW(p), gl = lerp(Ls.p0.y, lg, zu), arc = Math.max(0, lg - gl), ks = C.stop ? 1 : clamp(s, PK && (C.dc || C.nP > 0 || C.wk) ? (O.pkK ?? 0.8) : 0.8, 1.2);      /* L9：停步／起步段擺盪高度隨步幅縮的下限 O.pkK（預設 .8＝同舊） */
      const clr = (O.clrH ?? 0.06) * mw * (u < 0.5 ? Math.max(O.clr0 ?? 0.3, Math.sqrt(Math.sin(Math.PI * u))) : Math.sqrt(Math.sin(Math.PI * u)));      /* L4：抬腳第一格起就離地（前半段最低 0.3×clrH；舊＝√sin(πu)，u≈0 時 0＝貼地拖） */      /* L3：擺盪最低離地弧（Meshy 抬腳初段蹄貼地／穿地往前拖＝遊戲內貼地滑 40～55cm）；舊＝hRel*ks 不設下限；O.clrH 0＝關 */
      p.y = gl + arc + Math.max(hRel * ks, clr) + (Ls.settle ? (O.setH ?? 0.05) * mw * Math.sin(Math.PI * u) : 0);
      /* L6：擺盪結尾收斂（舊＝落地那格才把錨點放到地面，擺盪終點離地 2～5cm、跟錨點不同點）：u≥lkU 起落點鎖世界（鎖在當時的預測落點），水平平滑併入；u≥hkU 起離地高度平滑收到 0。O.lkU 0＝關 */
      const lkU = O.lkU ?? 0.8, hkU = O.hkU ?? 0.8, sst = x => x * x * (3 - 2 * x); let wL = 0, hk = 1;
      if (lkU > 0 && !Ls.settle) { if (u < lkU || !Ls.Pl) Ls.Pl = Pn.clone(); const sg_ = L10 && (O.l10E ?? 1) && (C.dc || C.nP > 0 || C.wk), lkE = sg_ ? (O.l10Ee ?? 0.9) : 1, hkS = sg_ ? Math.max(hkU, lkE) : hkU;      /* L10-1d：停步／起步段水平在 u 0.9 前收完、之後才降到地（舊＝水平與下降同時收到 u=1，最後一格貼地平移 3cm） */
        if (u >= lkU) wL = sst(clamp((u - lkU) / Math.max(1e-3, lkE - lkU), 0, 1)); if (u >= hkS) hk = 1 - sst(clamp((u - hkS) / Math.max(1e-3, 1 - hkS), 0, 1)); }
      if (L10 && Ls.cu && Ls.Pl) { const k_ = sst(u); Ls.cuP = Ls.p0.clone().lerp(Ls.Pl, k_); wL = 1; } if (wL > 0) { const P_ = L10 && Ls.cu && Ls.cuP ? Ls.cuP : Ls.Pl; p.x = lerp(p.x, P_.x, wL); p.z = lerp(p.z, P_.z, wL); }      /* L10：追步水平走直線 smoothstep（不跟 FK 蹄，FK 在別的相位） */
      const lg2 = gW(p); if (hk < 1) p.y = lg2 + Math.max(0, p.y - lg2) * hk;
      if (u >= 1) { if (L10 && Ls.cu && (C.dc || C.nP > 0 || C.wk)) { Ls.pk = true; Ls.pph = (((f.strike + f.duty / 2) % 1) + 1) % 1; Ls.pgw = C.gw; Ls.pkP = rw.clone(); Ls.pkY = yaw; } Ls.cu = false; Ls.cmpW = false;      /* L10-1c：追步落地後重新 park（FK 停在自己撐地中點） */ Ls.fly = false; Ls.Pl = null; Ls.a = new V(p.x, lg2, p.z); Ls.jl = C.Ph; Ls.pull = Ls.resF ? 0.9 : 1; Ls.resF = false; ev = 2; }
      else tgt[id] = { p, st: false, u, oz, gl: gl + arc + clr + (Ls.settle ? (O.setH ?? 0.05) * mw * Math.sin(Math.PI * u) : 0), ks, wL, hk, Pl: L10 && Ls.cu && Ls.cuP ? Ls.cuP : Ls.Pl }; }
    if (!Ls.fly) tgt[id] = { p: Ls.a.clone(), st: true, u: Ls.pk ? 0.5 : clamp(lt / f.duty, 0, 1) };      /* 撐地：蹄底最低點貼錨點地面；FK 的上下差先由肢帶高吸收、剩下給 IK */
    tgt[id].fy = fy;
    D_.st.push(Ls.fly ? 0 : 1); D_.ev.push(ev); (D_.tg || (D_.tg = [])).push([+tgt[id].p.x.toFixed(3), +tgt[id].p.y.toFixed(3), +tgt[id].p.z.toFixed(3)]); (D_.fk || (D_.fk = [])).push([+fm.x.toFixed(3), +fy.toFixed(3), +fm.z.toFixed(3)]); }
  /* ---- L3-3 肢帶高（L2 第二輪）：前後肢帶各自＝撐地腳「地面−FK 蹄底」的加權平均（權重 sin(π·撐地進度)+0.05，接觸邊緣小＝不跳）；
     沒撐地腳時慢慢回 0。上限 ±offM 腿長（預設 0.04）、俯仰 ±pM°（預設 4）；超過的由 IK／提前抬腳處理，不再壓身體。擺盪腳目標跟著肩/髖位移走。 */
  const off = {}, gp = {}, top0 = {}, tl = {}; C.go = C.go || { F: 0, H: 0 };
  for (const id of IDS) top0[id] = FKB[D.legs[id].top].getWorldPosition(new V());
  for (const k of ['F', 'H']) { const ids = IDS.filter(i => i[1] === k); let sw = 0, sy = 0; gp[k] = new V();
    for (const id of ids) { gp[k].add(top0[id]); const t = tgt[id]; if (!t.st) continue; const w = Math.sin(Math.PI * t.u) + 0.05; sw += w; sy += w * (t.p.y - t.fy); }
    const oL = (O.offM ?? 0.04) * D.legs[ids[0]].len * mw, raw = sw > 0 ? sy / sw : 0, kk = Math.min(1, dt / (sw > 0 ? (O.gT ?? 0.2) : 0.25));
    C.go[k] = fresh ? raw : lerp(C.go[k], raw, dt > 0 ? kk : 1); let yM = 1e9; if ((O.reach ?? 0.99) > 0) for (const id of ids) { const t = tgt[id]; if (!t.st) continue; const tp = top0[id], Lm = (id[1] === 'F' && (O.reachF ?? 0.97) > 0 ? (O.reachF ?? 0.97) * Math.min(D.legs.LF.len, D.legs.RF.len) : (O.reach ?? 0.99) * D.legs[id].len) * mw,      /* L8：前腳預設 reachF .97（L7 對照組 r97b；舊＝沒給 reachF 時 .99×自己腿長；退回＝xopt loco2 給 reachF:0 或還原 /tmp/lk/loco2_L8_0.js） */ /* L7：預設回 L5（前後腳都 .99×自己腿長）；O.reachF/O.reach 有給才用 L6 算法 */      /* L6：前腳用兩前腳較短的腿長算（LF len 1.176、RF 1.138 量法不同；雲端兩腳實際最遠都約 1.09～1.10） */      /* L6：後腳 .99→.95（停步後腳殘差 2cm 時 rch .96～.97）；前腳 IK 實際最多伸到約 .95 腿長（雲端著地浮 2～3cm 的格 rch .95～.97、殘差＝浮起量）；O.reachF .99＝回 L5 */ dh = Math.hypot(t.p.x - tp.x, t.p.z - tp.z); if (dh < Lm) yM = Math.min(yM, t.p.y + Math.sqrt(Lm * Lm - dh * dh) - tp.y); }
    for (const id of ids) { const t = tgt[id]; if (!(O.rchSw ?? 0) || t.st || !(t.u > 0.7) || C.stop) continue;      /* L5：預設關（清理後模板不需要；開著時前腳落地前 2 格肢帶頂 −0.047／−4°）；O.rchSw 1＝回 L4 */ const tp = top0[id], Lm = (O.reach ?? 0.99) * D.legs[id].len * mw, dh = Math.hypot(t.p.x - tp.x, t.p.z - tp.z), w = (t.u - 0.7) / 0.3; if (dh < Lm) yM = Math.min(yM, gW(t.p) + Math.sqrt(Lm * Lm - dh * dh) - tp.y + (1 - w) * 0.1 * mw); }      /* L5：reach 預設 .93→.99（模板已離線清理、前腳撐地本來就伸到 .96～.98；.93 會把前肢帶硬壓到 −0.04／−4°） */ /* L4：快落地的腳（u>0.7）提前把肢帶上限漸進帶入，避免著地那格肢帶突降 */      /* L4：Johansen h_max：肢帶不得高於「撐地腳搆得到錨點」的高度（舊＝只有加權平均，著地瞬間權重 0.05、前蹄搆不到而浮起） */
    gp[k].multiplyScalar(0.5); tl[k] = (O.tP ?? 0) ? gW(gp[k]) - gR : 0; let ow = Math.min(C.go[k], yM) - tl[k];
    if ((O.swF ?? 0) > 0 && C.pof && C.it - C.gsT < (O.swF ?? 0)) { const r = oL / (O.swF ?? 0) * dt; ow = C.pof[k] + clamp(ow - C.pof[k], -r, r); }      /* L6：走跑切換後 0.25 秒內肢帶目標淡入（每秒最多變 oL/0.25；舊＝切換那格直接跳）；O.swF 0＝關 */
    off[k] = tl[k] + clamp(ow, -oL, oL); (C.pof || (C.pof = {}))[k] = off[k] - tl[k]; }      /* L6：肢帶上限改成相對「肩/髖正下方地面」（地形線 tl；舊＝相對身體地面 gRoot，坡地 1～2° 就吃掉前肢帶一半額度）；O.tP 0＝回舊 */
  { const pv = RB.getWorldPosition(new V()), fF = gp.F.clone().sub(pv).dot(fwd), fH = gp.H.clone().sub(pv).dot(fwd), pM = Math.sin((O.pM ?? 4) * D2R), snT = clamp((tl.F - tl.H) / Math.max(1e-6, fF - fH), -0.5, 0.5), sn = clamp((off.F - tl.F - off.H + tl.H) / Math.max(1e-6, fF - fH), -pM, pM) + snT; let th = Math.asin(sn), y = (off.F + off.H) / 2 - (fF + fH) / 2 * sn; if ((O.pPri ?? 0) && Math.abs(sn - snT) >= pM - 1e-9) y = off.F < off.H ? off.F - fF * sn : off.H - fH * sn;      /* L6：俯仰頂限時讓要往下搆的那端照目標（舊＝兩端各差一半，前腳搆不到地；O.pPri 0＝回舊） */
    if (L10 && (O.l10H ?? 1)) { if (PK && (C.dc || C.nP > 0 || C.wk)) C.sgL = C.it; if (PK && (C.dc || (C.nP > 0 && !C.wk) || ((O.l10Hs ?? 0) && C.wk))) C.sdL = C.it;      /* 濾波只在停步段（O.l10Hs 1＝起步段也濾；本機站→跑試過：俯仰被限、前蹄浮 4cm／貼地拖 22cm） */ const act = C.it - (C.sdL ?? -9) < (O.l10Ht ?? 0.4), h = pv.y + y;      /* 世界高度（舊試：相對 gR，gR 隨撐地權重換腳變、單格跳 2cm） */      /* L10-2：停步／起步段（含結束後 0.4s）身體高度＝臨界阻尼濾波＋單格上限 1.1cm、俯仰單格 ≤1.1°（舊＝直接照算；O.l10H 0＝關） */
      if (!act || fresh || C.hF == null || !(dt > 0)) { C.hF = h; C.hV = 0; C.tF = th; }
      else { const wn = O.l10Hw ?? 25, mx = (O.l10Hm ?? 0.011) * dt * 30, mt = (O.l10Pm ?? 1.1) * D2R * dt * 30; C.hV += (wn * wn * (h - C.hF) - 2 * wn * C.hV) * dt; const dh = clamp(C.hV * dt, -mx, mx); C.hV = dh / dt; C.hF += dh; if ((O.l10Hc ?? 0) > 0 && C.hF > h + O.l10Hc) { C.hF = h + O.l10Hc; C.hV = 0; }      /* L10-2：（預設關，改用下面前後端上限）濾波後身高不得比原值高 l10Hc */ y = C.hF - pv.y; const yR = h - pv.y, thR = th; C.tF += clamp(th - C.tF, -mt, mt); th = C.tF; if ((O.l10Hu ?? 0.01) >= 0 && fF - fH > 1e-6) { const tu = O.l10Hu ?? 0.02, bF = yR + fF * Math.sin(thR) + tu, bH = yR + fH * Math.sin(thR) + tu, S0 = Math.sin(th), lo = fH < 0 ? (bH - y) / fH : -1, hi = fF > 0 ? (bF - y) / fF : 1;      /* L10-2：濾波後前／後肢帶端不得比原值高 >1cm（否則撐地腳搆不到＝浮）：先只改俯仰（身高不動），不夠才降身體 */
        if (y + fF * S0 > bF || y + fH * S0 > bH) { if (lo <= hi) th = Math.asin(clamp(clamp(S0, lo, hi), -0.9, 0.9)); else { const Ss = (bF - bH) / (fF - fH), yS = bF - fF * Ss, yN = Math.max(yS, y - (O.l10Hx ?? 0.003)), lo2 = (bH - yN) / fH, hi2 = (bF - yN) / fF; C.hF += yN - y; y = yN; th = Math.asin(clamp(lo2 <= hi2 ? clamp(S0, lo2, hi2) : (lo2 + hi2) / 2, -0.9, 0.9)); }      /* 兩端都太高：身體最多多降 0.3cm，其餘由俯仰兩端平分（各端最多差一半） */ C.tF = th; } } } }
    const ax = fwd.clone().cross(up).normalize(), R = new Q().setFromAxisAngle(ax, th), wq = RB.getWorldQuaternion(new Q()), pq = RB.parent.getWorldQuaternion(new Q());
    RB.quaternion.copy(pq.clone().invert().multiply(R.multiply(wq))); RB.position.copy(RB.parent.worldToLocal(pv.add(up.clone().multiplyScalar(y)))); RB.updateMatrixWorld(true); D_.hf = [+(pv.y).toFixed(4), +(C.hF ?? 0).toFixed(4)]; C.off = { F: off.F, H: off.H }; D_.ofs = [+(off.F - tl.F).toFixed(4), +(off.H - tl.H).toFixed(4), +((th - Math.asin(snT)) / D2R).toFixed(2)]; D_.tp = [+tl.F.toFixed(4), +tl.H.toFixed(4), +(Math.asin(snT) / D2R).toFixed(2)]; }      /* L6：ofs＝肢帶相對地形線（量上限用）；tp＝地形線 [前,後,俯仰°] */
  for (const id of IDS) { const t = tgt[id]; if (t.st) continue;      /* 擺盪目標＝肢帶調整後的 FK 蹄位置＋偏移（原生速度＝FK 本身，IK 不動） */
    const m2 = soleW(id, 'toe').add(soleW(id, 'heel')).multiplyScalar(0.5), y2 = Math.min(soleW(id, 'toe').y, soleW(id, 'heel').y, soleW(id, 'low').y), gR2 = gR + (C.off ? 0 : 0);
    t.p.set(m2.x + t.oz.x, Math.max(t.gl + (O.clr ?? 0) , y2 + (t.gl - gR) + (t.ks - 1) * Math.max(0, y2 - gR - fcB(id))), m2.z + t.oz.z);
    if (t.wL > 0) { t.p.x = lerp(t.p.x, t.Pl.x, t.wL); t.p.z = lerp(t.p.z, t.Pl.z, t.wL); } if (t.hk < 1) { const g3 = gW(t.p); t.p.y = g3 + Math.max(0, t.p.y - g3) * t.hk; }      /* L6：同上（肢帶調整後再套一次） */ const j_ = IDS.indexOf(id); D_.tg[j_] = [+t.p.x.toFixed(4), +t.p.y.toFixed(4), +t.p.z.toFixed(4)]; D_.fk[j_] = [+m2.x.toFixed(4), +y2.toFixed(4), +m2.z.toFixed(4)]; }
  /* ---- L3-4 腿 IK（從 FK 出發、最小改動） ---- */
  const wQ = o => o.getWorldQuaternion(new Q()), setWQ = (o, q) => { o.quaternion.copy(wQ(o.parent).invert().multiply(q)); o.updateMatrixWorld(true); };
  for (const id of IDS) { const Lg = D.legs[id], top = FKB[Lg.top], hoof = FKB[Lg.hoof], mids = Lg.mids.map(n => FKB[n]), t = tgt[id];
    const hs = new V().setFromMatrixScale(hoof.matrixWorld).x, loc = k => new V(...Lg.sole[k]).multiplyScalar(hs);
    if (id[1] === 'F' && (O.scap ?? 0.03) > 0) { const C4 = C.tp0 || (C.tp0 = {}); if (!C4[id]) C4[id] = top.position.clone(); const sL = (O.scap ?? 0.03) * Lg.len * mw;      /* L4：前肢肩胛前後滑移（≤0.03 腿長）幫前蹄搆錨點；撐地＝錨點−FK 蹄的前後差，擺盪＝0，0.06 秒平滑 */
      const m0 = soleW(id, 'toe').add(soleW(id, 'heel')).multiplyScalar(0.5), want = t.st ? clamp(t.p.clone().sub(m0).dot(fwd), -sL, sL) : 0, Ls4 = C.L[id]; Ls4.sh = fresh || Ls4.sh == null ? want : lerp(Ls4.sh, want, dt > 0 ? Math.min(1, dt / (O.scapT ?? 0.06)) : 1);
      if (Ls4.sh) { const pw = top.getWorldPosition(new V()).add(fwd.clone().multiplyScalar(Ls4.sh)); top.position.copy(top.parent.worldToLocal(pw)); top.updateMatrixWorld(true); } (D_.sh || (D_.sh = [])).push(+Ls4.sh.toFixed(4)); }
    let Qh = wQ(hoof); if (t.st && (O.stP ?? 0)) {      /* L5：模板已離線清理（撐地蹄朝向＝模板滾動），預設撐地保留 FK 蹄朝向；O.stP 1＝回舊（照 stancePitch 強制，run 後蹄會轉 40～57°） */ const ot = loc('toe').applyQuaternion(Qh), oh = loc('heel').applyQuaternion(Qh), dv = ot.clone().sub(oh), pc = Math.atan2(dv.y, Math.max(1e-6, dv.dot(fwd))), pd = lerp(lerp(crv(cW[0].feet[id].stancePitch, t.u), crv(cW[1].feet[id].stancePitch, t.u), C.gw), pc, C.wi);      /* L2：idle 時保留 FK 蹄朝向（原本壓成 0＝蹄轉 73°） */
      Qh = new Q().setFromAxisAngle(fwd.clone().cross(up).normalize(), pd - pc).multiply(Qh); }
    const om = loc('toe').add(loc('heel')).multiplyScalar(0.5).applyQuaternion(Qh), mnY = Math.min(...['toe', 'heel', 'low'].map(k => loc(k).applyQuaternion(Qh).y)), J = new V(t.p.x - om.x, t.p.y - mnY, t.p.z - om.z);
    const cum = mids.map(() => 0), wj = [1, 0.7, 0.4], align = () => { const pt = top.getWorldPosition(new V()), h = hoof.getWorldPosition(new V()), a = h.sub(pt).normalize(), b = J.clone().sub(pt).normalize(); if (a.dot(b) < 0.999999) setWQ(top, new Q().setFromUnitVectors(a, b).multiply(wQ(top))); };
    align();
    for (let it = 0; it < (O.it ?? 8); it++) { const pt = top.getWorldPosition(new V()), h = hoof.getWorldPosition(new V()), l = h.distanceTo(pt), dl = J.distanceTo(pt) - l; if (Math.abs(dl) < (O.tol ?? 0.003) * mw) break;      /* L2：長度差 <1cm 不彎關節（腿近打直時 1cm 要 15～20°），留給殘差 */
      const u = h.clone().sub(pt).divideScalar(l), Jc = mids.map((b, k) => { const lim = D.lim[Lg.mids[k]], ax = lim.ax.clone().applyQuaternion(wQ(b.parent)); return [ax, u.dot(ax.clone().cross(h.clone().sub(b.getWorldPosition(new V()))))* wj[k]]; });
      const lam = (O.lam ?? 0.05) * l, den = Jc.reduce((s_, c) => s_ + c[1] * c[1], 0) + lam * lam;
      Jc.forEach(([ax, jj], k) => { const b = mids[k], lim = D.lim[Lg.mids[k]], a0 = twist(FKq[Lg.mids[k]].clone().multiply(lim.mi), lim.ax); let d = jj * wj[k] * dl / den; const xl = id[1] === 'F' ? (O.limF ?? 15) * D2R : 0; d = clamp(cum[k] + d, lim.lo - xl - a0, lim.hi + xl - a0) - cum[k];      /* L4：前腳限位再放寬 limF 度（規格 A 第三順位；預設 15；L4 預設值改動：tol .01→.003、it 4→8、lam .1→.05、gT .04→.2、reach 新 .93） */ cum[k] += d;
        if (d) { b.quaternion.premultiply(new Q().setFromAxisAngle(lim.ax, d)); b.updateMatrixWorld(true); } });
      align(); }
    if (t.st || (PK && (C.dc || C.nP > 0 || C.wk) && (O.pkH ?? 1))) setWQ(hoof, Qh);      /* L9：停步／起步段擺盪腳也保留 IK 前的蹄朝向（短步 IK 彎膝多、蹄跟著轉＝蹄尖插地 4.5cm；O.pkH 0＝關） */
    const lo = ['toe', 'heel', 'low'].map(k => hoof.localToWorld(new V(...Lg.sole[k]))), m = lo[0].clone().add(lo[1]).multiplyScalar(0.5), mn = Math.min(...lo.map(p => p.y)), res = Math.hypot(m.x - t.p.x, mn - t.p.y, m.z - t.p.z);
    (D_.rch || (D_.rch = [])).push([+(top.getWorldPosition(new V()).distanceTo(new V(t.p.x, t.p.y, t.p.z)) / (Lg.len * mw)).toFixed(3), +(top.getWorldPosition(new V()).distanceTo(new V(m.x, mn, m.z)) / (Lg.len * mw)).toFixed(3)]);      /* L4 探針：肩/髖→目標、→蹄底（腿長倍） */
    if (res > (O.resM ?? 0.05)) C.L[id].resF = true;      /* 限位頂滿碰不到：下一步落點往身體靠（pull 0.9） */
    D_.res.push(+res.toFixed(4)); D_.sp.push([+m.x.toFixed(4), +m.z.toFixed(4)]); D_.so.push(+(mn - gW(m)).toFixed(4));
    const dqa = [Lg.top, ...Lg.mids, Lg.hoof].map(n => +(FKB[n].quaternion.angleTo(FKq[n]) / D2R).toFixed(1)); D_.dq.push(Math.max(...dqa)); (D_.dqa || (D_.dqa = [])).push(dqa); }
  D_.el = C.early; if (PK) { D_.pk = IDS.map(i => C.L[i].pk ? 1 : 0); D_.dc = C.dc ? 1 : 0; D_.wk = C.wk ? 1 : 0; D_.ac = +C.ac.toFixed(2); } D_.by = +RB.getWorldPosition(new V()).y.toFixed(4);      /* L9 探針 */ if (C.elog) D_.elog = C.elog.slice(-4); return true; }
