// 時間軸版產生器（離線）：給速度與轉向曲線，逐步模擬每隻腳何時抬、落在哪裡，烤成過渡片段。
// 撐地的蹄釘在世界上（位置與朝向都不動）；停下時最後一步落到站立位置；原地轉身時踏步跟上。
// 姿勢一樣由 gait.js 的兩骨封閉解算（彎曲方向寫死，只多一個肩/髖外張角）。
import * as THREE from 'three';
import { GAITS, applyBody, solveLegTg, girdleLimit, front3Heights, bump, smooth, lerp, wrap, D2R, plantSwingW } from './gait.js';

const KEYS = ['LF', 'RF', 'LH', 'RH'];
const IDLE = GAITS.idle;
const vNat = (G) => G.stride / G.T;

export const GAIT_THR = { a: 1.45, b: 3.3, h: 0.12 };      // 換步態門檻（物種可改：犬科較小）
export function pickGait(v, prev) {
  const { a, b, h } = GAIT_THR;
  if (prev === 'gallop') return v > b - h ? 'gallop' : v > a ? 'trot' : 'walk';
  if (prev === 'trot') return v > b + h ? 'gallop' : v > a - h ? 'trot' : 'walk';
  return v > b + h ? 'gallop' : v > a + h ? 'trot' : 'walk';
}

// 身體姿態：pos(x,z)、psi（朝向，0 = +z）。local→world
const toWorld = (B, lx, lz) => [B.x + lx * Math.cos(B.psi) + lz * Math.sin(B.psi), B.z - lx * Math.sin(B.psi) + lz * Math.cos(B.psi)];
const toLocal = (B, wx, wz) => { const dx = wx - B.x, dz = wz - B.z; return [dx * Math.cos(B.psi) - dz * Math.sin(B.psi), dx * Math.sin(B.psi) + dz * Math.cos(B.psi)]; };

// 預測 t0 之後 tau 秒的身體姿態（用速度與轉向曲線積分；原地轉身繞 pivot 點）
function predict(opt, B, t0, tau) {
  const P = { ...B }, n = Math.max(1, Math.ceil(tau / 0.01)), h = tau / n;
  for (let i = 0; i < n; i++) integ(opt, P, t0 + i * h, h);
  return P;
}
function integ(opt, B, t, h) {
  const v = opt.v(t), w = opt.w ? opt.w(t) : 0, pv = opt.pivot ?? 0;
  // 繞身體座標 (0, pv) 旋轉：先算 pivot 世界位置，轉完再放回
  const [px, pz] = toWorld(B, 0, pv);
  B.psi += w * h;
  const [qx, qz] = toWorld(B, 0, pv);
  B.x += px - qx + Math.sin(B.psi) * v * h; B.z += pz - qz + Math.cos(B.psi) * v * h;
}

export function simulate(rig, opt) {
  const fps = opt.fps || 30, sub = 4, dt = 1 / (fps * sub);
  const nF = Math.round(opt.dur * fps);
  const legs = {}, frames = [];
  const body = { x: 0, z: 0, psi: 0 };
  let phi = 0, gName = 'walk';
  // 腳的側向標準位置；鱷魚（ik3）依步態往身體下方收 inset（站立＝外撐、高走＝收），其他物種＝綁定值
  const xNom = (k, G = IDLE, a = 0) => { const L = rig.legs[k], x = L.bindJ[L.last].x; if (!L.ik3) return x;
    return x - (k[0] === 'L' ? 1 : -1) * lerp(IDLE[L.kind].inset || 0, G[L.kind].inset || 0, a); };
  const idleOff = (k) => rig.legs[k].bindJ[0].z + IDLE[rig.legs[k].kind].zStrike;
  const gaitOff = (G, k) => rig.legs[k].bindJ[0].z + G[rig.legs[k].kind].zStrike;
  const ctx = { rig, opt, xNom, idleOff, gaitOff, dt };
  if (opt.start === 'idle') {
    for (const k of KEYS) { const [wx, wz] = toWorld(body, xNom(k), idleOff(k)); legs[k] = { st: 'stance', ax: wx, az: wz, yaw: 0, phiS: -1, parked: true, act: 0 }; }
    phi = 0.35;
  } else {
    gName = opt.start.gait; phi = opt.start.phase; const G = GAITS[gName];
    for (const k of KEYS) {
      const t = wrap(phi - G.strike[k]), sweep = G.stride * G.duty, zS = gaitOff(G, k);
      if (t < G.duty) legs[k] = { st: 'stance', ax: xNom(k, G, 1), az: zS - sweep * (t / G.duty), yaw: 0, phiS: phi - t, parked: false, act: 1 };
      else { const u = (t - G.duty) / (1 - G.duty);
        legs[k] = { st: 'swing', fx: xNom(k, G, 1), fz: zS - sweep, tx: xNom(k, G, 1), tz: zS + vNat(G) * (1 - u) * (1 - G.duty) * G.T, fyaw: 0, tyaw: 0, phiL: phi - (t - G.duty), len: 1 - G.duty, act: 1, lock: false }; }
    }
  }
  let t = 0, prevG = gName;
  for (let f = 0; f <= nF; f++) {
    for (let s = 0; s < (f === 0 ? 1 : sub); s++) {
      if (f === 0) break;
      const vr = opt.v(t), v = Math.abs(vr), w = opt.w ? opt.w(t) : 0;
      if (opt.gaitAt) gName = opt.gaitAt(t, v, prevG); else if (v > 0.02 && !(opt.plant && opt.plant(t))) gName = pickGait(v, prevG);
      prevG = gName;
      const G = GAITS[gName];
      const need = KEYS.some(k => !legs[k].parked);
      const rmin = (v < 0.3 && need) ? Math.max(0.75, Math.min(1.6, Math.abs(w) / 0.45 * G.T)) / G.T : 0;
      phi += dt * Math.max(v / G.stride, rmin);
      integ(opt, body, t, dt);
      if (opt.hops) doHops(ctx, legs, body, t, phi);
      stepLegs(ctx, legs, G, gName, phi, body, v, w, t);
      t += dt;
    }
    const v = Math.abs(opt.v(t)), w = opt.w ? opt.w(t) : 0, G = GAITS[gName];
    const fr = { t, x: body.x, z: body.z, psi: body.psi, phi, g: gName, v, w, legs: {}, X: opt.body ? opt.body(t) : null };
    for (const k of KEYS) { fr.legs[k] = legs[k].st === 'hop' ? hopTg(ctx, legs[k], body, t, k) : legTg(ctx, legs[k], G, phi, body, v, k);
      if (opt.legAir) {      // 空中腳姿（飛撲）：相對站姿腳趾位置＋該側身體升降，與跳步軌跡混合
        const A = opt.legAir(t, k), tg = fr.legs[k];
        if (A && A.w > 0 && !tg.stance) { const Lk = rig.legs[k], w = Math.min(1, A.w), X0 = fr.X || {};
          const z0 = Lk.bindJ[0].z + IDLE[Lk.kind].zStrike, y0 = rig.groundY + Lk.clear + (k[1] === 'F' ? (X0.dhF || 0) : (X0.dhH || 0));
          tg.P = [lerp(tg.P[0], z0 + (A.dz || 0), w), lerp(tg.P[1], y0 + (A.dy || 0), w)];
          if (A.c !== undefined) tg.c = lerp(tg.c || 0, A.c, w); if (A.k !== undefined && tg.k !== undefined) tg.k = lerp(tg.k, A.k, w);
          if (tg.x !== undefined) tg.x = lerp(tg.x, xNom(k) + (A.dx || 0), w); if (A.latMax) tg.latMax = A.latMax; tg.hoofW = Math.max(tg.hoofW || 0, w); tg.yaw = lerp(tg.yaw || 0, 0, w); } }
      const ov = opt.legOv && opt.legOv(t, k);           // 單腳特殊動作（例：刨地）：相對錨點的位移
      if (ov && legs[k].st === 'stance') { const tg = fr.legs[k]; tg.P = [tg.P[0] + (ov.dz || 0), tg.P[1] + (ov.dy || 0)]; tg.stance = !(ov.dy > 0.003);
        if (ov.c) tg.c = ov.c; if (ov.dx !== undefined) { tg.x = (tg.x ?? xNom(k)) + ov.dx; if (ov.latMax) tg.latMax = ov.latMax; } if (ov.k !== undefined) tg.k = ov.k; if (ov.e !== undefined) tg.e = ov.e; if (ov.hoofW !== undefined) tg.hoofW = ov.hoofW; if (ov.hoofPitch !== undefined) tg.hoofPitch = ov.hoofPitch; tg.paw = true; } }
    frames.push(fr);
  }
  planHeights(rig, frames);
  if (rig.plantSmooth) smoothPlant(rig, frames, rig.plantSmooth);
  if (rig.swayFn) rig.swayFn(frames, GAITS);      // 鱷魚：走路軀幹左右彎、尾巴 S 形擺（逐格算後沿時間平滑）
  return frames;
}

// 水豚（rig.plantSmooth＝σ 格）：腳掌抬起角（以趾甲尖為軸）逐格算出後沿時間做高斯平滑。
// 短步（起步、轉彎、被打補步）的擺盪只有 3～4 格，照相位算會在一格內從平貼翻到 23°；平滑後每格變化受限。
// 支點是趾甲尖：角度變小只會讓腳掌更平，不會穿地。
function smoothPlant(rig, frames, sig) {
  const n = frames.length, R = Math.ceil(sig * 3);
  for (const k of KEYS) {
    const L = rig.legs[k], PL = L.plantLift ?? 28;
    const th = frames.map(f => { const tg = f.legs[k], hp = (tg.hoofPitch || 0) * 1.6; return tg.stance ? hp : hp + (tg.hoofW || 0) * (tg.plantLift ?? PL); });
    frames.forEach((f, i) => { let a = 0, w = 0; for (let j = -R; j <= R; j++) { const q = Math.min(n - 1, Math.max(0, i + j)), ww = Math.exp(-j * j / (2 * sig * sig)); a += ww * th[q]; w += ww; }
      f.legs[k] = { ...f.legs[k], hoofPitch: a / w / 1.6, hoofW: 0 }; });
  }
}

// 腳本跳步（例：野牛回身）：opt.hops = [{ k: ['LF','RF'], a, b, h }]；a~b 秒內這幾隻腳離地，
// 落點＝b 秒時身體姿態下的站立位置；期間 opt.hold(t) 為真時一般踏步邏輯不抬任何腳。
function doHops(ctx, legs, body, t, phi) {
  const { opt, xNom, idleOff } = ctx;
  for (const H of opt.hops) for (const k of H.k) {
    const L = legs[k];
    if (t >= H.a && t < H.b && L.hopH !== H) {
      const Bp = predict(opt, body, t, H.b - t), [tx, tz] = toWorld(Bp, xNom(k), idleOff(k));
      const fx = L.st === 'stance' ? L.ax : (L.tx ?? L.ax), fz = L.st === 'stance' ? L.az : (L.tz ?? L.az);
      const [flx, flz] = toLocal(body, fx, fz);
      Object.assign(L, { st: 'hop', hopH: H, fx, fz, flx, flz, fyaw: L.yaw ?? body.psi, tx, tz, tyaw: Bp.psi, parked: false });
    } else if (L.st === 'hop' && L.hopH === H && t >= H.b) Object.assign(L, { st: 'stance', ax: L.tx, az: L.tz, yaw: L.tyaw, phiS: phi, parked: true, act: 0 });
  }
}
function hopTg(ctx, L, body, t, k) {
  const { rig } = ctx; const Lk = rig.legs[k], H = L.hopH, I = IDLE[Lk.kind];
  const u = Math.min(1, Math.max(0, (t - H.a) / (H.b - H.a))), su = smooth(u), sn = Math.sin(Math.PI * u);
  // H.local：腳跟著身體一起轉（起點、落點都用身體座標），大角度轉身時腳不會被甩到旁邊
  const [fx, fz] = H.local ? [L.flx, L.flz] : toLocal(body, L.fx, L.fz), [tx, tz] = H.local ? [ctx.xNom(k), ctx.idleOff(k)] : toLocal(body, L.tx, L.tz);
  const out = { key: k, stance: false, s: u, P: [lerp(fz, tz, su), rig.groundY + Lk.clear + H.h * bump(u, 1.15, 2.1)], x: lerp(fx, tx, su),
    yaw: H.local ? 0 : lerp(L.fyaw, L.tyaw, su) - body.psi, hoofW: Math.min(1, sn * 1.6), hoofPitch: 0 };
  if (Lk.kind === 'front') { out.c = (H.c ?? 70) * bump(u, 1.3, 1.9); out.e = lerp(I.eStance[1], -15, sn); }
  else { out.c = Lk.paw ? 25 * bump(u, 1.3, 1.9) : 0; out.e = lerp(I.eStance[1], -10, sn); out.k = lerp(I.kStance[1], H.kk ?? 75, sn); }
  return out;
}

function stepLegs(ctx, legs, G, gName, phi, body, v, w, t) {
  const { rig, opt, xNom, idleOff, gaitOff } = ctx;
  const Z = rig.tlScale || 1;      // 門檻依體型（灰狼 0.6）
  if (opt.hold && opt.hold(t)) return;
  const still = (tt) => Math.abs(opt.v(tt)) < 0.02 && Math.abs(opt.w ? opt.w(tt) : 0) < 0.03;
  const plant = !!(opt.plant && opt.plant(t));
  const stopping = (still(t + 0.4) && v < 0.6) || plant;
  const aAct = Math.min(1, v / vNat(G));
  const DIAG = { LF: 'RH', RH: 'LF', RF: 'LH', LH: 'RF' };
  let order = KEYS;
  if (plant) order = [...KEYS].sort((a, b) => { const d = (k) => { const L = legs[k]; if (L.st !== 'stance') return -1; const [lx, lz] = toLocal(body, L.ax, L.az); return Math.hypot(lx - xNom(k), lz - idleOff(k)); }; return d(b) - d(a); });
  for (const k of order) {
    const L = legs[k];
    if (L.st === 'hop') continue;
    // 踩穩模式：一次只抬一隻（或它的對角腳），避免四腳同時離地
    const swingers = KEYS.filter(q => legs[q].st === 'swing');
    const mayLift = !plant || swingers.length === 0 || (swingers.length === 1 && swingers[0] === DIAG[k]);
    if (L.st === 'stance') {
      const [lx, lz] = toLocal(body, L.ax, L.az);
      const disp = Math.hypot(lx - xNom(k), lz - idleOff(k));
      if (L.parked) {
        if (v > 0.02 || disp > 0.04 * Z || Math.abs(L.yaw - body.psi) > 0.15) { L.parked = false; L.phiS = phi - G.duty * 0.5; }
        else continue;
      }
      const nominalSwing = !plant && wrap(phi - G.strike[k]) >= G.duty;
      const held = phi - L.phiS;
      const liftRel = lerp(idleOff(k), gaitOff(G, k) - G.stride * G.duty, aAct);
      // 側向被拖：離「站立寬度～目前步態寬度」這一段的距離（鱷魚高走腳往內收，兩者不同；其他物種兩者相同＝跟標準位置的距離）
      const xa = xNom(k), xb = xNom(k, G, 1), latE = lx < Math.min(xa, xb) ? Math.min(xa, xb) - lx : lx > Math.max(xa, xb) ? lx - Math.max(xa, xb) : 0;
      const dragged = plant ? (Math.abs(lz - idleOff(k)) > 0.15 * Z || Math.abs(lx - xNom(k)) > 0.11 * Z)
        : ((v > 0.05 && lz < liftRel - 0.06 * Z) || latE > 0.11 * Z || Math.abs(L.yaw - body.psi) > 0.45);
      if (((nominalSwing && held >= 0.55 * G.duty) || (dragged && held >= 0.3 * G.duty)) && mayLift) {
        if (stopping && !dragged && disp < 0.03 * Z && Math.abs(L.yaw - body.psi) < 0.15) { L.parked = true; continue; }
        const rem = nominalSwing ? 1 - wrap(phi - G.strike[k]) : 1 - G.duty;
        if (rig.paw || rig.plantP0) L.p0 = legTg(ctx, L, G, phi, body, v, k).hoofPitch;      // 掌型腿（與水豚蹠行腿）：擺盪起始的掌根上翻角接續撐地末值
        Object.assign(L, { st: 'swing', fx: L.ax, fz: L.az, fyaw: L.yaw, phiL: phi, len: Math.max(0.5 * (1 - G.duty), Math.min(1 - G.duty, rem)), lock: false, act: aAct });
        if (rig.minSwing) L.len = Math.max(L.len, rig.minSwing * Math.max(v / G.stride, Math.max(0.75, Math.min(1.6, Math.abs(w) / 0.45 * G.T)) / G.T));      // 鱷魚：擺盪至少 minSwing 秒（補步太短會一兩格就甩過去）
      } else if (stopping && still(t) && disp < 0.03 * Z && Math.abs(L.yaw - body.psi) < 0.15) L.parked = true;
    }
    if (L.st === 'swing') {
      const u = (phi - L.phiL) / L.len;
      if (!L.lock) {           // 預測落點：落地當下（或完全停下時）的身體姿態 × 落點偏移
        const rmin = Math.max(0.75, Math.min(1.6, Math.abs(w) / 0.45 * G.T)) / G.T;
        const rate = Math.max(v / G.stride, rmin);
        const tLeft = Math.max(0, (1 - u) * L.len / rate);
        const vLand = Math.abs(opt.v(t + tLeft));
        const a = stopping ? 0 : Math.min(1, vLand / vNat(G));
        let hz = tLeft + (v < 0.05 ? 0.25 : 0);
        if (stopping && !plant) { hz = 0; while (hz < 3 && !still(t + hz)) hz += 0.02; }     // 只預測到真正靜止的那一刻
        const Bp = predict(opt, body, t, hz);
        let [wx, wz] = toWorld(Bp, xNom(k, G, a), lerp(idleOff(k), gaitOff(G, k), a));
        if (rig.tgtRate && L.tFor === L.phiL) {      // 鱷魚：換步態時預測落點會跳（步頻差很多）→ 落點每秒最多移 tgtRate，腳不在一兩格內被甩過去
          const ddx = wx - L.tx, ddz = wz - L.tz, dd = Math.hypot(ddx, ddz), mx = rig.tgtRate * ctx.dt; if (dd > mx) { wx = L.tx + ddx * mx / dd; wz = L.tz + ddz * mx / dd; } }
        if (rig.tgtRate) L.tFor = L.phiL;
        L.tx = wx; L.tz = wz; L.tyaw = Bp.psi; L.aLand = a;
        if (u > 0.8) L.lock = true;
      }
      if (u >= 1) { Object.assign(L, { st: 'stance', ax: L.tx, az: L.tz, yaw: L.tyaw, phiS: phi, act: L.aLand ?? 1 });
        const [lx, lz] = toLocal(body, L.ax, L.az);
        if (stopping && (still(t) || plant) && Math.hypot(lx - xNom(k), lz - idleOff(k)) < 0.03 * Z) L.parked = true; }
    }
  }
}

function legTg(ctx, L, G, phi, body, v, k) {
  const { rig } = ctx;
  const Lk = rig.legs[k], P = G[Lk.kind], I = IDLE[Lk.kind];
  const yA = rig.groundY + Lk.clear;
  const out = { key: k };
  const eCurve = (arr, s) => s < 0.5 ? lerp(arr[0], arr[1], smooth(s / 0.5)) : lerp(arr[1], arr[2], smooth((s - 0.5) / 0.5));
  if (L.st === 'stance') {
    const s = L.parked ? 0.5 : Math.min(1, (phi - L.phiS) / G.duty);
    const a = L.parked ? 0 : (L.act ?? 1);
    const [lx, lz] = toLocal(body, L.ax, L.az);
    out.stance = true; out.s = s; out.P = [lz, yA]; out.x = lx; out.c = 0; out.yaw = L.yaw - body.psi;
    out.e = lerp(I.eStance[1], eCurve(P.eStance, s), a);
    if (Lk.kind === 'rear') out.k = lerp(I.kStance[1], eCurve(P.kStance, s), a);
    out.hoofW = 0;
    const bo = G.bo ?? 0.82; out.hoofPitch = (!L.parked && v > 0.05 && s > bo) ? (G.boA ?? 18) * a * smooth(G.bo === undefined ? (s - 0.82) / 0.18 : (s - bo) / (1 - bo)) : 0;      // G.bo：腳跟開始抬的撐地進度（水豚用，其他物種 0.82）
  } else {
    const u = Math.min(1, Math.max(0, (phi - L.phiL) / L.len));
    const a = Math.max(0.35, L.act ?? 1);
    const [fx, fz] = toLocal(body, L.fx, L.fz), [tx, tz] = toLocal(body, L.tx, L.tz);
    const d = Math.hypot(tx - fx, tz - fz);
    const h00 = 2 * u ** 3 - 3 * u ** 2 + 1, h01 = -2 * u ** 3 + 3 * u ** 2, h10 = u ** 3 - 2 * u ** 2 + u, h11 = u ** 3 - u ** 2;
    const m = -Math.min(0.55, 0.55 * a) * Math.max(0, tz - fz) * 0.5;
    const S5 = (x) => { x = Math.min(1, Math.max(0, x)); return x * x * x * (x * (6 * x - 15) + 10); };
    let zl = Lk.paw ? fz + (tz - fz) * S5(u) : h00 * fz + h01 * tz + (h10 + h11) * m;
    if (Lk.paw) {      // 掌型腿：身體座標裡腳往前伸不超過落點太多（快跑時會伸直搆不到）；軟上限，落點本身不受影響
      const tL = (1 - u) * L.len / Math.max(v / G.stride, 0.75 / G.T), c0 = tz - v * tL + 0.005, kk = 0.03; if (zl > c0) zl = c0 + kk * (1 - Math.exp(-(zl - c0) / kk)); }
    const xl = fx + (tx - fx) * smooth(u);
    const lift = Math.max(P.lift * a, 0.05) * Math.min(1, 0.4 + d / (G.stride * G.duty + 1e-6));
    out.stance = false; out.s = u; out.P = [zl, yA + lift * (Lk.paw ? bump(u, 1.3, 1.6) : bump(u, 1.15, 2.1))]; out.x = xl;
    out.yaw = lerp(L.fyaw, L.tyaw, smooth(u)) - body.psi;
    out.c = Lk.paw ? P.carpusMax * a * bump(u, 1.7, 1.9) : Lk.kind === 'front' ? P.carpusMax * a * bump(u, 1.3, 1.9) : 0;
    const e0 = P.eStance[2], e1 = P.eStance[0];
    out.e = u < 0.4 ? lerp(e0, P.eSwingMin * a, smooth(u / 0.4)) : lerp(P.eSwingMin * a, e1, smooth((u - 0.4) / 0.55));
    if (Lk.kind === 'rear') { const kk = P.kStance; const km = lerp(kk[2], P.kSwingMax, a); out.k = u < 0.4 ? lerp(kk[2], km, smooth(u / 0.4)) : lerp(km, kk[0], smooth((u - 0.4) / (P.kRet ?? 0.55))); }
    out.hoofW = Lk.plantSum ? a * plantSwingW(u) : u < 0.2 ? smooth(u / 0.2) : u > 0.72 ? 1 - smooth((u - 0.72) / 0.22) : 1;
    out.hoofPitch = Lk.plantSum ? (L.p0 ?? 18) * (1 - smooth(u / 0.4)) : (Lk.paw || rig.plantP0 ? (L.p0 ?? 18) : 18) * (1 - smooth(u / 0.2));
  }
  return out;
}

function planHeights(rig, frames) {
  const n = frames.length, lim = { F: [], H: [] };
  for (const f of frames) for (const side of ['F', 'H']) {
    let m = Infinity, tsum = 0, tn = 0;
    for (const k of KEYS) { if (k[1] !== side) continue; const tg = f.legs[k]; if (!tg.stance) continue;
      if (rig.legs[k].n3) { const H = front3Heights(rig, k, tg, tg.e); m = Math.min(m, H.upper); tsum += H.target; tn++; continue; }
      const G = GAITS[f.g], a = Math.min(1, f.v / vNat(G));
      // 外張時垂直可用長度變短：用 3D 距離算上限
      const L = rig.legs[k], e = (tg.x ?? L.bindJ[L.last].x) - L.bindJ[L.last].x;
      const lim2 = girdleLimit(rig, { reach: lerp(IDLE.reach, G.reach, a) }, k, tg);
      const R = lim2 - tg.P[1];
      m = Math.min(m, L.ik3 ? lim2 : tg.P[1] + Math.sqrt(Math.max(0, R * R - e * e))); }      // 鱷魚：girdleLimit 已含側向精確解
    if (tn) m = Math.min(m, tsum / tn);
    if (GAITS.idle[side === 'F' ? 'front' : 'rear'].h !== undefined) { const G = GAITS[f.g], kd = side === 'F' ? 'front' : 'rear', a = f.X && f.X.hA !== undefined ? f.X.hA : Math.min(1, f.v / vNat(G));      // 鱷魚：肩/髖高度上限（趴著 → 高走；動作可用 hA 指定）
      m = Math.min(m, rig.groundY + lerp(IDLE[kd].h, G[kd].h, a) + ((f.X && (side === 'F' ? f.X.hF : f.X.hH)) || 0)); }
    lim[side].push(m);
  }
  for (const side of ['F', 'H']) {
    const L = lim[side]; const top = Math.max(...L.filter(isFinite));
    let h = L.map(x => isFinite(x) ? x : top);
    if (rig.paw) { const h0 = h; h = h0.map((x, i) => { let m = x; for (let j = -5; j <= 5; j++) m = Math.min(m, h0[Math.min(n - 1, Math.max(0, i + j))]); return m; }); }      // 掌型腿：先侵蝕，讓下沉提早、不在單格掉
    for (let it = 0; it < 4; it++) {
      const sm = []; const sig = 3.2;
      for (let i = 0; i < n; i++) { let s = 0, w = 0; for (let j = -9; j <= 9; j++) { const q = Math.min(n - 1, Math.max(0, i + j)); const ww = Math.exp(-j * j / (2 * sig * sig)); s += ww * h[q]; w += ww; } sm.push(s / w); }
      h = sm.map((x, i) => Math.min(x, L[i]));
    }
    frames.forEach((f, i) => { f[side === 'F' ? 'hS' : 'hH'] = h[i]; f[side === 'F' ? 'limS' : 'limH'] = L[i]; });
  }
}

export function applyFrame(rig, fr) {
  const G = GAITS[fr.g], a = Math.min(1, fr.v / vNat(G));
  const nod = G.headNod * D2R * a * Math.cos(2 * (G.bobN || 2) * Math.PI * (fr.phi - 0.35));
  const spine = G.spine ? G.spine * D2R * a * Math.cos(2 * Math.PI * (fr.phi - G.spinePh)) : 0;
  const bend = Math.max(-0.22, Math.min(0.22, (fr.w || 0) * 0.16));
  let X = G.tail ? { ...(fr.X || {}), tail: ((fr.X && fr.X.tail) || 0) + lerp(GAITS.idle.tail || 0, G.tail, a) } : (fr.X || {});
  if (fr.sw) X = { tailLift: lerp(0, G.tailLift || 0, a), ...X, spineYaw: (X.spineYaw || 0) + fr.sw.spineYaw, neckYaw: (X.neckYaw || 0) + fr.sw.neckYaw,      // 鱷魚：走路左右擺疊在動作上
    tailYawArr: fr.sw.tailYawArr.map((y, i) => y + (X.tailYawArr ? X.tailYawArr[i] : 0)) };
  const hS = Math.min(fr.hS + (X.dhF || 0), isFinite(fr.limS) ? fr.limS : 9), hH = Math.min(fr.hH + (X.dhH || 0), isFinite(fr.limH) ? fr.limH : 9);
  const d = applyBody(rig, hS, hH, nod, spine + (X.spine || 0) * D2R, bend, (fr.X || G.tail || fr.sw) ? { ...X, spine: 0 } : null);
  for (const k of KEYS) d.legs[k] = solveLegTg(rig, k, fr.legs[k]);
  if (X.roll || X.rollDy) rollBody(rig, X.roll || 0, X.rollDy || 0, rig.groundY + (X.rollY || 0));      // 鱷魚死亡翻滾：整隻（含已解好的腿）繞身體前後軸轉
  return d;
}

// 繞身體前後軸（世界 z，過高度 y0、x＝0）翻滾 deg 度，再往上移 dy（目前只有鱷魚翻滾用）
export function rollBody(rig, deg, dy, y0) {
  const root = rig.B['root']; root.updateWorldMatrix(true, false);
  const wp = new THREE.Vector3().setFromMatrixPosition(root.matrixWorld), wq = root.getWorldQuaternion(new THREE.Quaternion());
  const grp = rig.obj.parent; grp.updateWorldMatrix(true, false);      // 以外層群組（身體）座標的前後軸為軸，不受群組在世界的位置影響
  const lp = grp.worldToLocal(wp.clone()), pv = grp.localToWorld(new THREE.Vector3(0, y0, lp.z));
  const r = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1).applyQuaternion(grp.getWorldQuaternion(new THREE.Quaternion())), deg * D2R);
  const np = wp.clone().sub(pv).applyQuaternion(r).add(pv).add(new THREE.Vector3(0, dy, 0));
  root.position.copy(np.applyMatrix4(root.parent.matrixWorld.clone().invert()));
  root.quaternion.copy(root.parent.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(r.multiply(wq))); root.updateMatrixWorld(true);
}

export function bakeFrames(rig, frames, name, fps = 30, rootMotion = false, rootYaw = false) {
  const names = Object.keys(rig.B), times = [], tracks = {};
  for (const nm of names) tracks[nm] = { q: [], p: [] };
  // rootYaw（夜鉤猞迴身等）：身體朝向的變化（相對第一格）也烤進根骨，遊戲播放時才看得到轉身；外層群組先歸零，烤完還原
  const grp = rootYaw ? rig.obj.parent : null, gSave = grp && { p: grp.position.clone(), q: grp.quaternion.clone() };
  if (grp) { grp.position.set(0, 0, 0); grp.quaternion.identity(); grp.updateMatrixWorld(true); }
  frames.forEach((fr, i) => { applyFrame(rig, fr); times.push(i / fps);
    if (rootYaw) {      // 世界座標：繞原點轉 (psi−psi0)，再平移 (x−x0, z−z0)（原點＝第一格身體位置）
      const root = rig.B['root'], f0 = frames[0];
      const wp = new THREE.Vector3().setFromMatrixPosition(root.matrixWorld), wq = root.getWorldQuaternion(new THREE.Quaternion());
      const r = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), fr.psi - f0.psi);
      const c0 = Math.cos(f0.psi), s0 = Math.sin(f0.psi), dxw = fr.x - f0.x, dzw = fr.z - f0.z;
      wp.applyQuaternion(r).add(new THREE.Vector3(dxw * c0 - dzw * s0, 0, dxw * s0 + dzw * c0));
      root.position.copy(wp.applyMatrix4(root.parent.matrixWorld.clone().invert()));
      root.quaternion.copy(root.parent.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(r.multiply(wq))); root.updateMatrixWorld(true);
    } else if (rootMotion) {       // 原地動作：把身體位移（相對第一格）烤進根骨
      const root = rig.B['root'], f0 = frames[0];
      const off = new THREE.Vector3(fr.x - f0.x, 0, fr.z - f0.z);
      const pq = root.parent.getWorldQuaternion(new THREE.Quaternion()).invert(), ps = root.parent.getWorldScale(new THREE.Vector3());
      off.applyQuaternion(pq).divide(ps); root.position.add(off); root.updateMatrixWorld(true);
    }
    for (const nm of names) { const b = rig.B[nm]; tracks[nm].q.push(...b.quaternion.toArray()); tracks[nm].p.push(...b.position.toArray()); } });
  if (grp) { grp.position.copy(gSave.p); grp.quaternion.copy(gSave.q); grp.updateMatrixWorld(true); }
  const kt = [];
  for (const nm of names) { kt.push(new THREE.QuaternionKeyframeTrack(nm + '.quaternion', times, tracks[nm].q));
    if (nm === 'root') kt.push(new THREE.VectorKeyframeTrack(nm + '.position', times, tracks[nm].p)); }
  return new THREE.AnimationClip(name, (frames.length - 1) / fps, kt);
}
