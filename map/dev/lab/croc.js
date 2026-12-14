// 鱷魚（croc）：四腳往外撐（sprawling），肩/髖離地只有約 0.21。用蹠行（plant）腿：前腳解到腕（frontHorselink）、後腳解到踝（rearHorselink），
// 腳掌（含趾）整塊剛體平貼地面。骨名對應（綁定位置左右對稱，逐一核對過）：
//   前腳：肩 frontUpr → 肘 frontLwr（肘往後、往外）→ 腕 frontHorselink；腳掌＝frontFoot＋三趾
//   後腳：髖 rearUpr → 膝 rearLwr（膝往前、往外）→ 踝 rearHorselink；腳掌＝rearFoot＋三趾
// 腿用 3D 兩骨解（L.ik3，只有鱷魚）：肩/髖→腕/踝用骨頭實長，膝/肘落在「極向量」那側——極向量取綁定姿勢的膝肘方向
//   （前腳肘往外、往後；後腳膝往外、往前），所以永遠不會反折。身體抬高（高走）時極向量往下轉 → 上臂/大腿往下內收；趴著時水平外撐。
//   腳的側向位置釘住：高走時往身體下方收 inset。
// 依據（Hutchinson et al. 2019, Sci Rep 9:19302；Renous et al. 2002）：
//   高走（high walk）＝側序走，duty 0.7 左右、身體離地；快走／小跑＝對角腳成對，duty 0.55；
//   鱷科（Crocodylus）跑快會用襲步／半跳躍（half-bound：兩後腳幾乎同時蹬、兩前腳一前一後），duty 0.3~0.45，相對步頻約 0.45、有騰空。
//   走路時軀幹左右彎（前腳往前伸的那側凸出）、尾巴跟著 S 形擺。休息時腹部貼地、四肢外撐。
// 遊戲距離換算：模型 1 單位 ≈ 遊戲 1.75 公尺（鱷魚全長 1.72 單位 ≈ 3 公尺）。奔跑 1.6 單位/秒 ≈ 遊戲 2.8 公尺/秒（岸上追擊 4.4×0.6＝2.64）。
import { lerp, smooth, D2R } from './gait.js';

export const CROC_M = 1 / 1.75;      // 遊戲公尺 → 模型單位

// 步態表（模型單位，直接給，不走岩羊縮放）。h＝肩/髖關節離地高度上限；inset＝腳往身體下方收的量（側向，0＝綁定的外撐寬度）；
// zStrike＝腕/踝落點在肩/髖前方距離；sway＝走路時軀幹左右彎（spine 度）、頭頸抵銷（neck）、尾巴 S 形擺幅（tail 度）與沿尾巴的相位延遲（lag）
const cg = (o) => ({ reach: 0.97, bob: 0, bobN: 2, headNod: 0, spine: 0, spinePh: 0, crouch: 0, comp: 0, bo: 0.72, boA: 14, ...o });
export const CROC_TABLE = {
  idle: cg({ name: 'idle', idle: true, T: 3.0, stride: 0, duty: 1.0, strike: { LH: 0, LF: 0, RH: 0, RF: 0 },
    front: { zStrike: -0.01, lift: 0, carpusMax: 0, eStance: [0, 0, 0], eSwingMin: 0, h: 0.188, inset: 0 },
    rear: { zStrike: -0.12, lift: 0, kStance: [0, 0, 0], kSwingMax: 0, eStance: [0, 0, 0], eSwingMin: 0, h: 0.19, inset: 0 },
    bob: 0.003, bobN: 1, headNod: 1.0, sway: { spine: 0, neck: 0, tail: 0, lag: 0 } }),
  // 高走：側序（LH→LF→RH→RF），duty 0.72，身體抬離地面
  walk: cg({ name: 'walk', T: 1.15, stride: 0.28, duty: 0.72, strike: { LH: 0.0, LF: 0.25, RH: 0.5, RF: 0.75 },
    front: { zStrike: 0.10, lift: 0.035, carpusMax: 0, eStance: [0, 0, 0], eSwingMin: 0, h: 0.255, inset: 0.045 },
    rear: { zStrike: 0.08, lift: 0.035, kStance: [0, 0, 0], kSwingMax: 0, eStance: [0, 0, 0], eSwingMin: 0, h: 0.262, inset: 0.06 },
    bob: 0.003, headNod: 1.5, sway: { spine: 7, neck: 4, tail: 12, lag: 0.07 } }),
  // 快走／小跑：對角腳成對（後腳略先），duty 0.55
  trot: cg({ name: 'trot', run: true, T: 0.62, stride: 0.40, duty: 0.55, strike: { LH: 0.0, RF: 0.03, RH: 0.5, LF: 0.53 },
    front: { zStrike: 0.11, lift: 0.045, carpusMax: 0, eStance: [0, 0, 0], eSwingMin: 0, h: 0.25, inset: 0.05 },
    rear: { zStrike: 0.085, lift: 0.045, kStance: [0, 0, 0], kSwingMax: 0, eStance: [0, 0, 0], eSwingMin: 0, h: 0.256, inset: 0.06 },
    crouch: 0.004, comp: 0.006, bobN: 2, headNod: 1.5, sway: { spine: 6, neck: 3.5, tail: 10, lag: 0.06 } }),
  // 奔跑：半跳躍（兩後腳幾乎同時蹬 → 騰空 → 兩前腳一前一後落），脊椎上下屈伸、左右擺小
  gallop: cg({ name: 'gallop', run: true, T: 0.45, stride: 0.72, duty: 0.30, strike: { LH: 0.0, RH: 0.05, LF: 0.44, RF: 0.50 },
    front: { zStrike: 0.12, lift: 0.06, carpusMax: 0, eStance: [0, 0, 0], eSwingMin: 0, h: 0.262, inset: 0.055 },
    rear: { zStrike: 0.09, lift: 0.06, kStance: [0, 0, 0], kSwingMax: 0, eStance: [0, 0, 0], eSwingMin: 0, h: 0.27, inset: 0.065 },
    crouch: 0.006, comp: 0.01, bobN: 1, headNod: 1.0, spine: 11.0, spinePh: 0.3, bo: 0.6, boA: 16, tailLift: 6,
    sway: { spine: 2, neck: 1.5, tail: 5, lag: 0.05 } }),
  // 咬住拖行（循環）：咬著往後退（對角腳成對、步子小而快），甩頭、身體扭（遊戲拖 3 公尺／1.5 秒；這裡 0.81 單位/秒 ≈ 1.4 公尺/秒）
  drag: cg({ name: 'drag', T: 0.42, stride: -0.34, duty: 0.6, strike: { LH: 0.0, RF: 0.02, RH: 0.5, LF: 0.52 }, bo: 0.9, boA: 0,
    front: { zStrike: -0.09, lift: 0.03, carpusMax: 0, eStance: [0, 0, 0], eSwingMin: 0, h: 0.225, inset: 0.035 },
    rear: { zStrike: -0.1, lift: 0.03, kStance: [0, 0, 0], kSwingMax: 0, eStance: [0, 0, 0], eSwingMin: 0, h: 0.235, inset: 0.045 },
    headNod: 2.0, sway: { spine: 4, neck: 2, tail: 8, lag: 0.06 }, thrash: { neck: 18, head: 8, roll: 7 } }),
};

// 走路左右擺：以左前腳落地為基準（左前腳往前伸時軀幹凸向左、頭朝右，尾巴也朝右），尾巴是沿長度延遲的 S 形波
// 膝肘往下轉的量：肩/髖離地 0.19（趴著）→ 0°；0.26（高走）→ 前 28°、後 34°
export const KD = { front: [0.19, 0, 0.26, 28], rear: [0.19, 0, 0.26, 34] };
export const TAIL_NAMES = ['tail1', 'tail2', 'tail3', 'tail4', 'tail5', 'tail6', 'tail7'];
const TAIL_W = [0.5, 0.75, 0.9, 1.0, 1.1, 1.15, 1.2];      // 每節擺幅倍率（越往尾端越大）
export function crocSwayAt(G, ph, a) {
  const S = G.sway; if (!S) return null;
  const c = (d) => Math.cos(2 * Math.PI * (ph - G.strike.LF - d));
  const o = { spineYaw: -S.spine * a * c(0), neckYaw: S.neck * a * c(0.04), tailYawArr: TAIL_W.map((w, i) => S.tail * a * w * c(0.08 + i * S.lag) * 0.35) };
  if (G.thrash) { const H = G.thrash, sn = Math.sin(2 * Math.PI * ph);      // 拖行：每步甩一次頭（咬著獵物左右扯）
    o.neckYaw += H.neck * sn; o.headYaw = H.head * Math.sin(2 * Math.PI * (ph - 0.06)); o.neckRoll = H.roll * sn; o.spineRoll = -0.5 * H.roll * sn; o.neck = 6; }
  return o;
}

// 只影響鱷魚的設定
export function crocSetup(rig, mesh) {
  rig.swayAt = crocSwayAt;
  rig.tlScale = 0.33;      // 換步門檻依體型（腿長 0.28＝岩羊的 0.26；灰狼 0.6）
  rig.plantP0 = true; rig.plantSmooth = 1.5; rig.tgtRate = 0.8; rig.minSwing = 0.2;      // 腳跟抬起角在撐地末段→擺盪之間連續（沿用水豚的做法）
  // 尾巴：俯仰集中在前段（下垂貼地）、左右擺分到全部
  rig.tailChain = [['tail1', 0.4], ['tail2', 0.3], ['tail3', 0.2], ['tail4', 0.1], ['tail5', 0], ['tail6', 0], ['tail7', 0]];
  rig.tailFollow = { probe: 'tail4', y: rig.bind['tail4'].wp.y - rig.groundY, base: 'tail1' };      // 尾巴第 4 節維持綁定時的離地高度（尾巴拖在地上，不穿地也不翹起）
  // 腳掌支點：腳掌網格最前、最低的點（趾尖底）
  const g = mesh.geometry, pos = g.attributes.position, si = g.attributes.skinIndex, sw = g.attributes.skinWeight, v = new (rig.bind.root.wp.constructor)();
  mesh.updateMatrixWorld(true);
  const own = {}; mesh.skeleton.bones.forEach((b, i) => { for (const k in rig.legs) { const L = rig.legs[k], a = rig.B[L.names[L.last]]; let p = b; while (p) { if (p === a) own[i] = k; p = p.parent; } } });
  const pts = { LF: [], RF: [], LH: [], RH: [] };
  for (let i = 0; i < pos.count; i++) { let b = -1, bw = 0; for (let k = 0; k < 4; k++) { const w = sw.getComponent(i, k); if (w > bw) { bw = w; b = si.getComponent(i, k); } }
    if (!own[b]) continue; mesh.getVertexPosition(i, v); v.applyMatrix4(mesh.matrixWorld); pts[own[b]].push([v.y, v.z, v.x]); }
  const info = {};
  for (const k in rig.legs) { const L = rig.legs[k], A = rig.bind[L.names[L.last]].wp, P = pts[k];
    const ymin = Math.min(...P.map(p => p[0]));
    let best = null; for (const p of P) if (p[0] < ymin + 0.01 && (!best || p[1] > best[1])) best = p;
    L.toeD = [best[1] - A.z, best[0] - A.y]; rig.B[L.names[L.last]].updateMatrixWorld(true);
    L.toeLocal = new (A.constructor)(best[2], best[0], best[1]).applyMatrix4(rig.B[L.names[L.last]].matrixWorld.clone().invert());      // 量測用：趾尖支點（骨頭座標）
    L.plantLift = 30; L.plantSum = true; info[k] = L.toeD.map(x => +x.toFixed(3));
    const J = L.bindJ; L.ik3 = true; L.seg3 = [J[0].distanceTo(J[1]), J[1].distanceTo(J[2])];
    const u = J[2].clone().sub(J[0]).normalize(), m = J[1].clone().sub(J[0]); L.pole0 = m.sub(u.multiplyScalar(m.dot(u))).normalize();
    L.kd = L.kind === 'front' ? KD.front : KD.rear; info[k + '_pole'] = L.pole0.toArray().map(x => +x.toFixed(2)); }
  // 走路左右擺（時間軸版）：每格依當下步態與相位算，再沿時間平滑（換步態時相位基準不同，不准單格跳）
  rig.swayFn = (frames, GAITS) => {
    const raw = frames.map(f => { const G = GAITS[f.g], a = Math.min(1, f.v / (G.stride / G.T || 1)); return crocSwayAt(G, f.phi, a) || { spineYaw: 0, neckYaw: 0, tailYawArr: TAIL_W.map(() => 0) }; });
    const n = frames.length, sig = 2.5, R = 8;
    frames.forEach((f, i) => { const o = { spineYaw: 0, neckYaw: 0, tailYawArr: TAIL_W.map(() => 0) }; let ws = 0;
      for (let j = -R; j <= R; j++) { const q = Math.min(n - 1, Math.max(0, i + j)), w = Math.exp(-j * j / (2 * sig * sig)); ws += w;
        o.spineYaw += w * raw[q].spineYaw; o.neckYaw += w * raw[q].neckYaw; raw[q].tailYawArr.forEach((x, m) => o.tailYawArr[m] += w * x); }
      o.spineYaw /= ws; o.neckYaw /= ws; o.tailYawArr = o.tailYawArr.map(x => x / ws); f.sw = o; });
  };
  return info;
}
