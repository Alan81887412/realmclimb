// 登界 動作實驗：離線步態產生器（純 FK 輸出，烤成片段）
// 座標：x 側向（左 +）、y 上、z 前。跑步機座標系：身體不前進，地面以 v 往後。
import * as THREE from 'three';

const D2R = Math.PI / 180;
const dir2 = (incl) => [Math.sin(incl), -Math.cos(incl)];           // 傾角（自垂直向下量，+ 往前）→ (z,y)
const inclOf = (dz, dy) => Math.atan2(dz, -dy);
const bump = (u, a, b) => {                                          // 0..1 平滑峰值，兩端為 0
  if (u <= 0 || u >= 1) return 0;
  const pk = a / (a + b), m = Math.pow(pk, a) * Math.pow(1 - pk, b);
  return Math.pow(u, a) * Math.pow(1 - u, b) / m;
};
const smooth = (x) => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x); };
const lerp = (a, b, t) => a + (b - a) * t;
const wrap = (x) => x - Math.floor(x);

// ---- 步態參數（岩羊走路）。數值依據：側向序列走、duty 0.6~0.75、腕撐地打直、擺盪屈曲。
export const WALK = {
  name: 'walk',
  T: 0.95,              // 週期（秒）
  stride: 0.86,         // 每週期前進（模型單位；前腿長約 1.05）
  duty: 0.66,
  strike: { LH: 0.0, LF: 0.25, RH: 0.5, RF: 0.75 },   // 側向序列
  front: { zStrike: 0.30, lift: 0.11, carpusMax: 58, eStance: [20, 36, 15], eSwingMin: -32, hoofFold: 0.9 },
  rear:  { zStrike: 0.27, lift: 0.085, kStance: [42, 50, 40], kSwingMax: 70, eStance: [22, 34, 14], eSwingMin: -28 },
  reach: 0.965,         // 撐地時肩/髖到蹄距離上限（佔最大伸長）
  bob: 0.012,           // 額外身體起伏
  headNod: 3.0,         // 度
};

// 小跑：對角腳成對（左後+右前、右後+左前），duty < 0.5 有短暫騰空
export const TROT = {
  name: 'trot', run: true, T: 0.56, stride: 1.30, duty: 0.40,
  strike: { LH: 0.0, RF: 0.02, RH: 0.5, LF: 0.52 },
  front: { zStrike: 0.31, lift: 0.17, carpusMax: 88, eStance: [24, 44, 18], eSwingMin: -45 },
  rear:  { zStrike: 0.30, lift: 0.13, kStance: [44, 54, 38], kSwingMax: 82, eStance: [24, 42, 16], eSwingMin: -40 },
  reach: 0.965, crouch: 0.03, comp: 0.035, bob: 0, bobN: 2, headNod: 2.5, spine: 0,
};
// 奔跑：偶蹄類橫向襲步（後腳先、前腳後，前腳離地後騰空收腳）
export const GALLOP = {
  name: 'gallop', run: true, T: 0.46, stride: 2.05, duty: 0.27,
  strike: { LH: 0.0, RH: 0.11, LF: 0.38, RF: 0.48 },
  front: { zStrike: 0.33, lift: 0.24, carpusMax: 112, eStance: [26, 48, 18], eSwingMin: -55 },
  rear:  { zStrike: 0.36, lift: 0.20, kStance: [46, 58, 36], kSwingMax: 92, eStance: [26, 46, 16], eSwingMin: -50 },
  reach: 0.965, crouch: 0.04, comp: 0.04, bob: 0, bobN: 1, headNod: 4.0, spine: 6.0, spinePh: 0.30,
};


export class Rig {
  constructor(root3d, opt = {}) {
    this.obj = root3d;
    const B = {}; root3d.traverse(o => { if (o.isBone) B[o.name.replace(/\./g, '')] = o; });
    this.B = B;
    root3d.updateMatrixWorld(true);
    this.bind = {};
    for (const n in B) {
      const b = B[n];
      this.bind[n] = { q: b.quaternion.clone(), p: b.position.clone(), wp: new THREE.Vector3().setFromMatrixPosition(b.matrixWorld), wq: b.getWorldQuaternion(new THREE.Quaternion()) };
    }
    const legs = {};
    const mk = (key, side, names, kind) => {
      const J = names.map(n => this.bind[n].wp.clone());
      const seg = []; for (let i = 0; i < J.length - 1; i++) {
        const L3 = J[i].distanceTo(J[i + 1]), dx = J[i + 1].x - J[i].x;
        seg.push(Math.sqrt(Math.max(1e-8, L3 * L3 - dx * dx)));
      }
      legs[key] = { key, side, kind, names, x: J.map(j => j.x), seg, bindJ: J };
    };
    const has = (n) => !!B[n];
    // 犬科（灰狼）：有 frontUpr 但沒有 frontLeg_04 → 趾行「掌」型腿（肩→肘→腕→掌；髖→膝→飛節→掌）
    // 掌型腿（趾行：犬科、貓科）：灰狼自動判斷；猛虎、夜鉤猞等由 opt.paw 指定
    this.paw = !opt.plant && (!!opt.paw || (has('frontUprL') && !has('frontLegL_04') && has('rearUprL') && !has('rearLegL_04')));
    // 蹠行（箭豬、熊等）：腿只解到腕/踝（兩骨），腳掌整塊平貼地面（剛體），擺盪時腳跟先抬
    // opt.legNames（水豚等骨名左右不對稱的模型）：直接指定各腿關節骨名，沒指定的腿照預設規則
    const LN = opt.legNames || {};
    if (opt.plant) for (const s of ['L', 'R']) {
      mk(s + 'F', s, LN[s + 'F'] || [has('frontUpr' + s) ? 'frontUpr' + s : 'clavicle' + s, 'frontLwr' + s, 'frontHorselink' + s], 'front');
      mk(s + 'H', s, LN[s + 'H'] || [has('rearLeg' + s + '_01') ? 'rearLeg' + s + '_01' : 'rearUpr' + s, 'rearLwr' + s, has('rearLeg' + s + '_04') ? 'rearLeg' + s + '_04' : 'rearHorselink' + s], 'rear');
    }
    else for (const s of ['L', 'R']) {
      // 前：肩→肘→腕→腳趾（frontFoot 若有，當掌內剛體跳過）；後：髖→膝→飛節→掌→腳趾（rearLeg_04 若有，當蹠骨中段剛體跳過）
      if (this.paw) { mk(s + 'F', s, ['frontUpr' + s, has('frontLwr' + s) ? 'frontLwr' + s : 'frontLeg' + s + '_03', 'frontHorselink' + s, 'frontToe' + s], 'front');
        // 猛虎：rearLeg_04 才是著地的掌根（rearFoot→rearToe 只是趾尖、還往上翹），掌＝rearLeg_04→rearFoot，趾尖當剛體
        if (opt.paw && has('rearLeg' + s + '_04')) mk(s + 'H', s, ['rearLeg' + s + '_01', 'rearLwr' + s, 'rearHorselink' + s, 'rearLeg' + s + '_04', 'rearFoot' + s], 'rear');
        else mk(s + 'H', s, [has('rearUpr' + s) ? 'rearUpr' + s : 'rearLeg' + s + '_01', 'rearLwr' + s, 'rearHorselink' + s, 'rearFoot' + s, 'rearToe' + s], 'rear'); continue; }
      if (has('frontUpr' + s) && has('frontLeg' + s + '_04')) mk(s + 'F', s, ['frontUpr' + s, 'frontLwr' + s, 'frontLeg' + s + '_04', 'frontHorselink' + s, 'frontToe' + s], 'front');
      else if (has('frontFoot' + s)) mk(s + 'F', s, ['clavicle' + s, 'frontLwr' + s, 'frontHorselink' + s, 'frontFoot' + s, 'frontToe' + s], 'front');   // 野豬：沒有 frontUpr，肩＝clavicle、肘＝frontLwr、腕＝frontHorselink、球節＝frontFoot
      else mk(s + 'F', s, ['clavicle' + s, 'frontLwr' + s, 'frontHorselink' + s, 'frontToe' + s], 'front');      // 野鹿：上臂＋前臂合成一節（肘包在裡面）
      // 野牛：後腿多一節（rearLeg_04＝球節、rearFoot＝繫骨中段）→ 球節用 rearLeg_04，rearFoot 當剛體跳過
      mk(s + 'H', s, [has('rearLeg' + s + '_01') ? 'rearLeg' + s + '_01' : 'rearUpr' + s, 'rearLwr' + s, 'rearHorselink' + s, has('rearLeg' + s + '_04') ? 'rearLeg' + s + '_04' : 'rearFoot' + s, 'rearToe' + s], 'rear');
    }
    for (const k in legs) { const L = legs[k]; L.paw = this.paw; L.felid = this.paw && !!opt.paw; L.plant = !!opt.plant; L.n3 = L.names.length === 4 && !L.paw && !L.plant; L.last = L.names.length - 1;
      if (L.paw) {     // 掌：綁定時的掌骨傾角（平貼地）、掌相對前臂／蹠骨的角度
        const J = L.bindJ, n = L.last, inc = (a, b) => inclOf(J[b].z - J[a].z, J[b].y - J[a].y);
        L.psiB = inc(n - 1, n); L.relB = L.psiB - inc(n - 2, n - 1); L.pawLen = L.seg[n - 1];
        if (L.kind === 'front') { L.clav = 'clavicle' + L.side; const c = this.bind[L.clav].wp; L.clavV = [J[0].z - c.z, J[0].y - c.y]; } } }
    this.legs = legs;
    this.rootBind = this.bind['root'].wp.clone();
    this.spineNames = ['spine2', 'spine_04', 'spine_02', 'spine_03'].filter(has).slice(0, 2);
    this.tailName = ['tail4', 'tail1', 'tail2', 'tail3'].find(has);
    if (this.paw) this.tlScale = 0.6;
    if (this.paw) this.tailChain = [['tail_01', 0.3], ['tail1', 0.3], ['tail2', 0.25], ['tail3', 0.15]].filter(([n]) => has(n));
    if (this.paw && opt.paw) this.tailChain = [['tail1', 0.12], ['tail_02', 0.14], ['tail2', 0.18], ['tail3', 0.18], ['tail_05', 0.1], ['tail4', 0.14], ['tail_06', 0.14], ['tail_07', 0.1]].filter(([n]) => has(n));      // 貓科長尾：整條分段彎，掃起來才有弧度
    // 腿長（前腿各節總和）：步態依腿長等比縮放用
    this.legLen = legs.LF.seg.reduce((a, b) => a + b, 0);
  }

  // 蹄底離地（綁定姿勢）：每隻蹄找權重主要屬於蹄骨的頂點
  measureHooves(mesh) {
    mesh.updateMatrixWorld(true);
    const g = mesh.geometry, pos = g.attributes.position, si = g.attributes.skinIndex, sw = g.attributes.skinWeight;
    const boneIdx = {}; mesh.skeleton.bones.forEach((b, i) => boneIdx[b.name] = i);
    const v = new THREE.Vector3();
    let gmin = Infinity; const hmin = {};
    for (let i = 0; i < pos.count; i++) {
      mesh.getVertexPosition(i, v); v.applyMatrix4(mesh.matrixWorld);
      if (v.y < gmin) gmin = v.y;
      let best = -1, bw = 0;
      for (let k = 0; k < 4; k++) { const w = sw.getComponent(i, k); if (w > bw) { bw = w; best = si.getComponent(i, k); } }
      const bn = mesh.skeleton.bones[best]?.name.replace(/\./g, '');
      if (bn) hmin[bn] = Math.min(hmin[bn] ?? Infinity, v.y);
    }
    this.groundY = gmin;
    for (const k in this.legs) { const L = this.legs[k], tn = L.names[L.last];
      const par = this.B[tn].parent?.name.replace(/\./g, '');      // 野牛：蹄骨的父骨（被跳過的繫骨段）也算
      const sole = Math.min(hmin[tn] ?? Infinity, hmin[L.names[L.last - 1]] ?? Infinity, hmin[par] ?? Infinity);
      if (L.plant) { let m = Infinity; this.B[tn].traverse(o => { if (o.isBone) m = Math.min(m, hmin[o.name.replace(/\./g, '')] ?? Infinity); }); L.sole = m;
        L.clear = this.bind[tn].wp.y - (isFinite(m) ? m : gmin);
        // 腳掌：踝→腳尖（踝的後代骨中最前的那根）的身體座標偏移，用來算「以腳尖為軸抬腳跟」
        let tip = this.bind[tn].wp; this.B[tn].traverse(o => { if (o.isBone) { const w = this.bind[o.name.replace(/\./g, '')].wp; if (w.z > tip.z) tip = w; } });
        L.toeD = [tip.z - this.bind[tn].wp.z, -L.clear]; continue; }
      L.sole = sole; L.clear = this.bind[tn].wp.y - (isFinite(sole) ? sole : gmin); }
    return { gmin, legs: Object.fromEntries(Object.entries(this.legs).map(([k, L]) => [k, [L.sole, L.clear, L.seg]])) };
  }

  // 前腿：從肘算起的虛擬骨（前臂+掌骨+繫骨，給定腕屈 c、球節 e）
  static frontVirtual(seg, c, e) {
    const [, a, b, p] = seg;
    const v = [0, 0];
    for (const [L, ang] of [[a, 0], [b, -c], [p, -c + e]]) { const d = dir2(ang); v[0] += L * d[0]; v[1] += L * d[1]; }
    return { len: Math.hypot(v[0], v[1]), a0: inclOf(v[0], v[1]) };
  }
  // 4 節前腿：從肩算起（上段 a、掌骨 b、繫骨 p；給定腕屈 c、球節 e）
  static front3Virtual(seg, c, e) {
    const [a, b, p] = seg; const v = [0, 0];
    for (const [L, ang] of [[a, 0], [b, -c], [p, -c + e]]) { const d = dir2(ang); v[0] += L * d[0]; v[1] += L * d[1]; }
    return { len: Math.hypot(v[0], v[1]), a0: inclOf(v[0], v[1]) };
  }
  // 撐地（腕打直）時，要讓肩到蹄的距離剛好＝d，球節要多少（二分搜尋，限制在解剖範圍）
  static fitFetlock(seg, d, lo = -15, hi = 65) {
    const f = (e) => Rig.front3Virtual(seg, 0, e * D2R).len - d;    // e 越大腿越短
    if (f(lo) < 0) return { e: lo, ok: false };
    if (f(hi) > 0) return { e: hi, ok: false };
    let a = lo, b = hi; for (let i = 0; i < 30; i++) { const m = (a + b) / 2; if (f(m) > 0) a = m; else b = m; }
    return { e: (a + b) / 2, ok: true };
  }
  // 後腿：從膝算起（脛骨+蹠骨+繫骨，給定飛節 k=180-內角、球節 e）
  static rearVirtual(seg, k, e) {
    const [, t, m, p] = seg;
    const v = [0, 0];
    for (const [L, ang] of [[t, 0], [m, k], [p, k + e]]) { const d = dir2(ang); v[0] += L * d[0]; v[1] += L * d[1]; }
    return { len: Math.hypot(v[0], v[1]), a0: inclOf(v[0], v[1]) };
  }

  // 兩骨解析解：彎曲方向固定（side = -1 往後 / +1 往前），回傳中間關節與是否搆不到
  static twoBone(S, P, l1, l2, side) {
    let dz = P[0] - S[0], dy = P[1] - S[1], d = Math.hypot(dz, dy);
    let clamped = false;
    const dmax = (l1 + l2) * 0.9995, dmin = Math.abs(l1 - l2) * 1.001;
    if (d > dmax) { clamped = d / (l1 + l2); dz *= dmax / d; dy *= dmax / d; d = dmax; }
    if (d < dmin) { dz *= dmin / d; dy *= dmin / d; d = dmin; }
    const a = (l1 * l1 - l2 * l2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, l1 * l1 - a * a));
    const ux = dz / d, uy = dy / d;
    const mx = S[0] + ux * a, my = S[1] + uy * a;
    const c1 = [mx - uy * h, my + ux * h], c2 = [mx + uy * h, my - ux * h];
    const M = side < 0 ? (c1[0] < c2[0] ? c1 : c2) : (c1[0] > c2[0] ? c1 : c2);
    return { M, Pc: [S[0] + dz, S[1] + dy], clamped };
  }
}

// ---- 腳的時間函數：回傳 stance/swing 與局部進度
function legPhase(G, key, ph) {
  const t = wrap(ph - G.strike[key]);
  if (t < G.duty) return { stance: true, s: t / G.duty, t };
  return { stance: false, s: (t - G.duty) / (1 - G.duty), t };
}

// 單腳在跑步機座標的蹄（蹄骨關節）目標＋末端角度
function legTarget(rig, G, key, ph) {
  const L = rig.legs[key], P = G[L.kind], v = G.stride / G.T;
  const girZ = L.bindJ[0].z;
  const zS = girZ + P.zStrike, sweep = G.stride * G.duty, zL = zS - sweep;
  const yA = rig.groundY + L.clear;
  const lp = legPhase(G, key, ph);
  const out = { key, stance: lp.stance, s: lp.s };
  const eS = P.eStance;
  const eStance = (s) => s < 0.5 ? lerp(eS[0], eS[1], smooth(s / 0.5)) : lerp(eS[1], eS[2], smooth((s - 0.5) / 0.5));
  if (lp.stance) {
    out.P = [zS - sweep * lp.s, yA];
    out.e = eStance(lp.s);
    out.c = 0;
    if (L.kind === 'rear') { const k = P.kStance; out.k = lp.s < 0.5 ? lerp(k[0], k[1], smooth(lp.s / 0.5)) : lerp(k[1], k[2], smooth((lp.s - 0.5) / 0.5)); }
    out.hoofW = 0; const bo = G.bo ?? 0.82; out.hoofPitch = (lp.s > bo && !G.idle) ? (G.boA ?? 18) * smooth(G.bo === undefined ? (lp.s - 0.82) / 0.18 : (lp.s - bo) / (1 - bo)) : 0;   // 離地前踵先起（breakover）
  } else {
    const u = lp.s, Ts = (1 - G.duty) * G.T;
    // 前後：Hermite，兩端速度接上撐地（-v）的一部分
    const m = -v * Ts * 0.55;
    const h00 = 2 * u ** 3 - 3 * u ** 2 + 1, h10 = u ** 3 - 2 * u ** 2 + u, h01 = -2 * u ** 3 + 3 * u ** 2, h11 = u ** 3 - u ** 2;
    const S5 = (x) => x * x * x * (x * (6 * x - 15) + 10);
    const z = L.paw ? zL + (zS - zL) * S5(u) : h00 * zL + h10 * m + h01 * zS + h11 * m;
    const y = yA + P.lift * (L.paw ? bump(u, 1.3, 1.6) : bump(u, 1.15, 2.1));
    out.P = [z, y];
    out.c = L.paw ? P.carpusMax * bump(u, 1.7, 1.9) : L.kind === 'front' ? P.carpusMax * bump(u, 1.3, 1.9) : 0;
    // 球節：撐地末值 → 擺盪屈曲 → 著地前伸回
    const eEnd = eS[2], eStr = eS[0];
    out.e = u < 0.4 ? lerp(eEnd, P.eSwingMin, smooth(u / 0.4)) : lerp(P.eSwingMin, eStr, smooth((u - 0.4) / 0.55));
    if (L.kind === 'rear') { const k = P.kStance; out.k = u < 0.4 ? lerp(k[2], P.kSwingMax, smooth(u / 0.4)) : lerp(P.kSwingMax, k[0], smooth((u - 0.4) / (P.kRet ?? 0.55))); }
    out.hoofW = L.plantSum ? plantSwingW(u) : u < 0.2 ? smooth(u / 0.2) : u > 0.72 ? 1 - smooth((u - 0.72) / 0.22) : 1;
    out.hoofPitch = L.plantSum ? (G.boA ?? 18) * (1 - smooth(u / 0.4)) : (G.swingPitch ?? 18) * (1 - smooth(u / 0.2));
  }
  if (L.ik3) out.x = L.bindJ[L.last].x - (L.side === 'L' ? 1 : -1) * (P.inset || 0);      // 鱷魚：腳的側向位置釘住（身體左右扭時腳不跟著滑），高走時往身體下方收 inset
  return out;
}

// 水豚腳掌擺盪抬起量：前段接上 breakover，中段就開始慢慢放平（落地前已平，不在最後一兩格猛轉）
// breakover 角在擺盪前 40% 漸退、抬腳角同步漸增（兩者相加＝平順交接）；擺盪 50%～92% 放平
export const plantSwingW = (u) => smooth(u / 0.4) * (1 - smooth((u - 0.5) / 0.42));

// 撐地時肩/髖最高可到的高度（保證搆得到、留伸長裕度）
function girdleLimit(rig, G, key, tg) {
  const L = rig.legs[key];
  let R;
  if (L.paw) return pawGirdle(L, tg, G.reach);
  if (L.plant) { R = (L.seg[0] + L.seg[1]) * G.reach;
    if (L.ik3) {      // 鱷魚：3D 兩骨（實長）→ 肩/髖高上限＝√(R²−dz²−dx²)
      const R3 = (L.seg3[0] + L.seg3[1]) * G.reach, dz = tg.P[0] - L.bindJ[0].z, dX = (tg.x ?? L.x[L.last]) - L.x[0];
      return tg.P[1] + Math.sqrt(Math.max(0, R3 * R3 - dz * dz - dX * dX)); } }
  else if (L.n3) R = Rig.front3Virtual(L.seg, 0, Math.max(10, tg.e) * D2R).len * G.reach;
  else { const vr = L.kind === 'front' ? Rig.frontVirtual(L.seg, 0, tg.e * D2R) : Rig.rearVirtual(L.seg, tg.k * D2R, tg.e * D2R); R = (L.seg[0] + vr.len) * G.reach; }
  const dz = tg.P[0] - L.bindJ[0].z;
  return tg.P[1] + Math.sqrt(Math.max(0, R * R - dz * dz));
}

// 掌型腿（犬科）：掌平貼地 → 掌根（腕／蹠趾關節）位置固定，肩/髖到掌根的距離上限＝上兩節（後腿含飛節角 k）總長 × reach
export function pawBase(L, P, pitchDeg = 0) { const d = dir2(L.psiB - pitchDeg * PAW_PITCH * D2R); return [P[0] - L.pawLen * d[0], P[1] - L.pawLen * d[1]]; }
export function pawChain(L, k = 0) { return L.kind === 'front' ? L.seg[0] + L.seg[1] : L.seg[0] + Rig.rearVirtual([0, L.seg[1], L.seg[2], 0], k * D2R, 0).len; }
function pawGirdle(L, tg, reach) {
  const B = pawBase(L, tg.P), R = pawChain(L, tg.k || 0) * reach;
  let dz = B[0] - L.bindJ[0].z, dy = 0;
  if (L.clav) { const sh = scapShift(L, B[0], B[1], L.bindJ[0].z, B[1] + R); dz -= sh.dz; dy = sh.dy; }
  return B[1] + Math.sqrt(Math.max(0, R * R - dz * dz)) - dy;
}
export const PAW_PITCH = 1.5;
// 犬科肩胛骨會隨前腳前後擺動（肩關節跟著前移／後移，增加步幅、肩不用壓低）：角度＝SCAP × 前腳相對肩的傾角，限制 ±SCAP_MAX
export const SCAP = 0.5, SCAP_MAX = 16;
export function scapShift(L, baseZ, baseY, shZ, shY) {
  const a = Math.max(-SCAP_MAX * D2R, Math.min(SCAP_MAX * D2R, SCAP * Math.atan2(baseZ - shZ, Math.max(0.05, shY - baseY))));
  const [vz, vy] = L.clavV, c = Math.cos(a), s = Math.sin(a);
  return { a, dz: vz * c - vy * s - vz, dy: vy * c + vz * s - vy };      // 往前轉 a：肩關節位移
}     // 掌型腿離地前「掌根先起」：比蹄大（腳趾撐地、掌根上翻）

// 4 節前腿：讓球節剛好是 eT 的肩高（目標），與球節 8° 時的肩高（上限，腿幾乎伸直）
export function front3Heights(rig, key, tg, eT) {
  const L = rig.legs[key], dz = tg.P[0] - L.bindJ[0].z;
  const h = (e, r) => { const R = Rig.front3Virtual(L.seg, 0, e * D2R).len * r; return tg.P[1] + Math.sqrt(Math.max(0, R * R - dz * dz)); };
  return { target: h(eT, 1), upper: h(8, 0.995) };
}

// 預先算整個週期的身體高度曲線（離線，可平滑）
export function planBody(rig, G, N = 120) {
  const hS = [], hH = [];
  for (let i = 0; i < N; i++) {
    const ph = i / N; let f = Infinity, r = Infinity, lf = 0, lr = 0, ft = 0, fn = 0;
    for (const k of ['LF', 'RF', 'LH', 'RH']) {
      const tg = legTarget(rig, G, k, ph); if (!tg.stance) continue;
      if (k[1] === 'F' && rig.legs[k].n3) { const H = front3Heights(rig, k, tg, tg.e); f = Math.min(f, H.upper); ft += H.target; fn++; lf += Math.sin(Math.PI * tg.s); continue; }
      const lim = girdleLimit(rig, G, k, tg);
      if (k[1] === 'F') { f = Math.min(f, lim); lf += Math.sin(Math.PI * tg.s); } else { r = Math.min(r, lim); lr += Math.sin(Math.PI * tg.s); }
    }
    if (fn) f = Math.min(f, ft / fn);
    if (G.front.h !== undefined) { f = Math.min(f, rig.groundY + G.front.h); r = Math.min(r, rig.groundY + G.rear.h); }      // 鱷魚：肩/髖高度上限（高走／趴著）
    if (G.run) {
      const st = (k) => { const L = rig.legs[k]; if (L.plant) return rig.groundY + L.clear + (L.seg[0] + L.seg[1]) * G.reach; if (L.paw) return pawGirdle(L, { P: [L.bindJ[0].z + L.pawLen * Math.sin(L.psiB), rig.groundY + L.clear], k: 50 }, G.reach);
        if (L.n3) return rig.groundY + L.clear + Rig.front3Virtual(L.seg, 0, 0.6).len * G.reach;
        const vr = L.kind === 'front' ? Rig.frontVirtual(L.seg, 0, 0.6) : Rig.rearVirtual(L.seg, 0.85, 0.6);
        return rig.groundY + L.clear + (L.seg[0] + vr.len) * G.reach; };
      const dF = Math.min(st('LF'), st('RF')) - G.crouch - G.comp * lf, dR = Math.min(st('LH'), st('RH')) - G.crouch - G.comp * lr;
      if (!rig.legs.LF.n3) f = Math.min(f, dF); r = Math.min(r, dR);      // 4 節前腿的承重下沉已含在球節曲線裡
    }
    hS.push(f); hH.push(r);
  }
  const fill = (arr) => {             // 騰空格（沒有腳撐地）：用前後撐地格內插（循環）
    const n = arr.length, idx = arr.map((x, i) => isFinite(x) ? i : -1).filter(i => i >= 0); if (!idx.length || idx.length === n) return arr;
    return arr.map((x, i) => { if (isFinite(x)) return x; let a = i, b = i; while (!isFinite(arr[(a + n) % n])) a--; while (!isFinite(arr[b % n])) b++;
      const xa = arr[(a + n) % n], xb = arr[b % n]; return xa + (xb - xa) * (i - a) / (b - a); });
  };
  const sm = (arr0) => {              // 循環高斯平滑後整體下移，保證不超過上限
    const arr = fill(arr0);
    const n = arr.length, out = []; const w = [];
    const sig = n * 0.06; for (let k = -18; k <= 18; k++) w.push(Math.exp(-k * k / (2 * sig * sig)));
    const ws = w.reduce((a, b) => a + b, 0);
    for (let i = 0; i < n; i++) { let s = 0; for (let k = -18; k <= 18; k++) s += w[k + 18] * arr[(i + k + n) % n]; out.push(s / ws); }
    let over = 0; for (let i = 0; i < n; i++) over = Math.max(over, out[i] - arr[i]);
    return out.map(x => x - over);
  };
  return { N, hS: sm(hS), hH: sm(hH) };
}

const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _v3 = new THREE.Vector3();

// 把骨頭轉到「指向 target（世界）」：最小旋轉
function aimBone(bone, child, targetW) {
  bone.updateWorldMatrix(true, false);
  const bp = _v.setFromMatrixPosition(bone.matrixWorld);
  child.updateWorldMatrix(false, false);
  const cp = _v2.setFromMatrixPosition(child.matrixWorld);
  const cur = cp.sub(bp).normalize(), want = _v3.copy(targetW).sub(bp).normalize();
  const dq = _q.setFromUnitVectors(cur, want);
  const wq = bone.getWorldQuaternion(_q2);
  const nw = dq.multiply(wq);
  const pq = bone.parent.getWorldQuaternion(new THREE.Quaternion()).invert();
  bone.quaternion.copy(pq.multiply(nw));
  bone.updateMatrixWorld(true);
}

// ---- 套用某一相位的姿勢，回傳診斷
export function applyPose(rig, G, plan, ph) {
  const idx = wrap(ph) * plan.N, i0 = Math.floor(idx) % plan.N, i1 = (i0 + 1) % plan.N, fr = idx - Math.floor(idx);
  const bob = G.bob * Math.cos(2 * (G.bobN || 2) * Math.PI * ph);
  let hS = lerp(plan.hS[i0], plan.hS[i1], fr), hH = lerp(plan.hH[i0], plan.hH[i1], fr);
  hS = Math.min(hS, hS + bob); hH = Math.min(hH, hH + bob);
  const nod = G.headNod * D2R * Math.cos(2 * (G.bobN || 2) * Math.PI * (ph - 0.35)) - (G.spine ? G.spine * D2R * Math.cos(2 * Math.PI * (ph - G.spinePh)) : 0);
  const spine = G.spine ? G.spine * D2R * Math.cos(2 * Math.PI * (ph - G.spinePh)) : 0;
  const sw = G.sway && rig.swayAt ? rig.swayAt(G, ph, 1) : null;      // 鱷魚：走路軀幹左右彎、尾巴 S 形擺
  const diag = applyBody(rig, hS, hH, nod, spine, 0, sw ? { ...sw, tail: G.tail || 0, tailLift: G.tailLift || 0 } : G.tail ? { tail: G.tail } : null);
  diag.ph = ph;
  for (const key of ['LF', 'RF', 'LH', 'RH']) diag.legs[key] = solveLeg(rig, G, key, ph);
  return diag;
}

export function applyBody(rig, hS, hH, nodRad, spineRad, yawBend = 0, X = null, _dp = 0, _it = 0) {
  const B = rig.B, bind = rig.bind;
  for (const n in B) { B[n].quaternion.copy(bind[n].q); B[n].position.copy(bind[n].p); }
  const sB = rig.legs.LF.bindJ[0].clone().add(rig.legs.RF.bindJ[0]).multiplyScalar(0.5), hB = rig.legs.LH.bindJ[0].clone().add(rig.legs.RH.bindJ[0]).multiplyScalar(0.5), rB = rig.rootBind;
  const Dz = sB.z - hB.z, Dy = sB.y - hB.y;
  const pitch = Math.asin(Math.max(-1, Math.min(1, (hS - hH) / Math.hypot(Dz, Dy)))) - Math.atan2(Dy, Dz) + _dp;
  const root = B['root'];
  root.position.y = bind['root'].p.y;     // 先回綁定
  root.updateWorldMatrix(true, false);
  // 根骨世界位置：讓髖關節落在高度 hH（根骨不一定在髖）；root 的父層可能有縮放／旋轉：用世界位移換算
  const off = rB.clone().sub(hB).applyAxisAngle(new THREE.Vector3(1, 0, 0), -pitch);
  const wantW = new THREE.Vector3(hB.x, hH, hB.z).add(off);
  const parentInv = root.parent.matrixWorld.clone().invert();
  const loc = wantW.clone().applyMatrix4(parentInv);
  root.position.copy(loc);
  const pw = root.parent.getWorldQuaternion(new THREE.Quaternion());
  const rotW = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -pitch);
  root.quaternion.copy(pw.clone().invert().multiply(rotW).multiply(bind['root'].wq));
  root.updateMatrixWorld(true);
  // 脊椎屈伸：腰椎（spine2）＋胸椎（spine_04）各分一半
  if (spineRad) {
    const fl = spineRad;
    for (const nm of rig.spineNames) { const b = B[nm]; if (!b) continue;
      const bw = b.getWorldQuaternion(new THREE.Quaternion());
      const r = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), fl * 0.5);
      b.quaternion.copy(b.parent.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(r).multiply(bw)); b.updateMatrixWorld(true); }
  }
  // 犬科脊椎屈伸大：彎完後肩高會偏離規劃值 → 以髖為軸微調俯仰，讓肩回到 hS（只有掌型腿物種）
  const spAll = (spineRad || 0) + (X && X.spine ? X.spine * D2R : 0);
  if (rig.paw && spAll && _it < 3) {
    const yS = (rig.B[rig.legs.LF.names[0]].getWorldPosition(new THREE.Vector3()).y + rig.B[rig.legs.RF.names[0]].getWorldPosition(new THREE.Vector3()).y) / 2;
    if (Math.abs(yS - hS) > 2e-4) return applyBody(rig, hS, hH, nodRad, spineRad, yawBend, X, _dp - (yS - hS) / Math.hypot(Dz, Dy), _it + 1);
  }
  if (yawBend) for (const [nm, f] of [[rig.spineNames[0], 0.35], [rig.spineNames[1], 0.35], ['neck1', 0.6]]) { const b = B[nm]; if (!b) continue;
    const bw = b.getWorldQuaternion(new THREE.Quaternion());
    const r = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yawBend * f);
    b.quaternion.copy(b.parent.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(r).multiply(bw)); b.updateMatrixWorld(true); }
  // 頭頸點頭
  const nod = nodRad;
  const neck = B['neck1'];
  if (neck) {
    const nw = neck.getWorldQuaternion(new THREE.Quaternion());
    const r = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), nod + pitch * 0.6);
    neck.quaternion.copy(neck.parent.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(r).multiply(nw));
    neck.updateMatrixWorld(true);
  }
  if (X) {   // 動作用的頭頸、軀幹額外角度（度）
    const rotW = (nm, axis, deg) => { const b = B[nm]; if (!b || !deg) return; const bw = b.getWorldQuaternion(new THREE.Quaternion());
      const r = new THREE.Quaternion().setFromAxisAngle(axis, deg * D2R);
      b.quaternion.copy(b.parent.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(r).multiply(bw)); b.updateMatrixWorld(true); };
    const ax = new THREE.Vector3(1, 0, 0), ay = new THREE.Vector3(0, 1, 0), az = new THREE.Vector3(0, 0, 1);
    if (X.jaw) rotW('jaw_01', ax, X.jaw);
    for (const sn of rig.spineNames) { rotW(sn, ax, (X.spine || 0) * 0.5); rotW(sn, ay, (X.spineYaw || 0) * 0.5); rotW(sn, az, (X.spineRoll || 0) * 0.5); }
    rotW('neck1', ax, X.neck || 0); rotW('neck1', ay, X.neckYaw || 0); rotW('neck1', az, X.neckRoll || 0);
    rotW('head', ax, X.head || 0); rotW('head', ay, X.headYaw || 0);
    let tF = 0;
    if (rig.tailFollow) {      // 鱷魚：尾巴前段下垂／抬起，讓尾巴第 4 節維持貼地高度（身體抬高、俯仰時尾巴不穿地也不翹）
      const TF = rig.tailFollow, b0 = B[TF.base].getWorldPosition(new THREE.Vector3()), p0 = B[TF.probe].getWorldPosition(new THREE.Vector3());
      const dzh = Math.hypot(p0.z - b0.z, p0.x - b0.x), want = rig.groundY + TF.y + (X.tailLift || 0) * D2R * dzh;
      const fs = rig.tailChain.filter(([n]) => n !== TF.probe).slice(0, 3).reduce((a, [, f]) => a + f, 0);
      tF = (Math.atan2(want - b0.y, dzh) - Math.atan2(p0.y - b0.y, dzh)) / D2R / fs; }
    if (rig.tailChain) { rig.tailChain.forEach(([tn, f], i) => { rotW(tn, ax, ((X.tail || 0) + tF) * f); rotW(tn, ay, X.tailYawArr ? X.tailYawArr[i] || 0 : (X.tailYaw || 0) * f); }); }
    else if (rig.tailName) rotW(rig.tailName, ax, X.tail || 0);
  }
  const out = { hS, hH, pitch: pitch / D2R, legs: {} };
  if (rig.paw) {      // 鼻尖仰角（相對綁定，+ 抬頭）：頭骨→鼻（head_01）方向
    const hp = B['head'].getWorldPosition(new THREE.Vector3()), np = B['head_01'].getWorldPosition(new THREE.Vector3());
    const hb = bind['head'].wp, nb = bind['head_01'].wp;
    out.nose = (Math.atan2(np.y - hp.y, Math.hypot(np.z - hp.z, np.x - hp.x)) - Math.atan2(nb.y - hb.y, Math.hypot(nb.z - hb.z, nb.x - hb.x))) / D2R;
  }
  return out;
}

// 鱷魚外撐腿：3D 兩骨解。肩/髖 → 踝/腕目標（實長），膝/肘落在極向量那側（前腳肘往外後、後腳膝往外前，永遠不反折）；
// 身體越高，極向量越往下轉（kd：肩/髖離地 h0 時轉 b0 度、h1 時轉 b1 度）→ 趴著時膝肘外撐水平、高走時上臂/大腿往下（內收）。腳掌剛體平貼（同蹠行）。
function solveIK3(rig, L, tg, S3, xNom) {
  const B = rig.B, sgn = L.side === 'L' ? 1 : -1;
  const A = new THREE.Vector3(tg.x === undefined ? xNom : tg.x, tg.P[1], tg.P[0]);
  const th = tg._thFix ?? 0;
  const u = A.clone().sub(S3); let d = u.length(); const l1 = L.seg3[0], l2 = L.seg3[1], dmax = (l1 + l2) * 0.9995;
  let clamped = false; if (d > dmax) { clamped = d / (l1 + l2); d = dmax; }
  u.normalize(); const Ac = S3.clone().addScaledVector(u, d);
  const [h0, b0, h1, b1] = L.kd, hg = S3.y - rig.groundY, beta = (b0 + (b1 - b0) * Math.min(1, Math.max(0, (hg - h0) / (h1 - h0))) + (tg.kneeDrop || 0)) * D2R;
  const p = L.pole0.clone().applyAxisAngle(new THREE.Vector3(0, 0, 1), -sgn * beta);
  if (tg.poleYaw) p.applyAxisAngle(new THREE.Vector3(0, 1, 0), tg.poleYaw * D2R);
  const n = p.sub(u.clone().multiplyScalar(p.dot(u))).normalize();
  const a = (l1 * l1 - l2 * l2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, l1 * l1 - a * a));
  const M = S3.clone().addScaledVector(u, a).addScaledVector(n, h);
  aimBone(B[L.names[0]], B[L.names[1]], M); aimBone(B[L.names[1]], B[L.names[2]], Ac);
  // 腳掌：平貼（綁定世界朝向）＋轉向 yaw＋以腳尖為軸抬腳跟 th
  const hoof = B[L.names[L.last]], ax = new THREE.Vector3(1, 0, 0).applyAxisAngle(new THREE.Vector3(0, 1, 0), tg.yaw || 0);
  const want = rig.bind[L.names[L.last]].wq.clone();
  if (tg.yaw) want.premultiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), tg.yaw));
  if (tg.hoofRoll) want.premultiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), tg.hoofRoll));
  want.premultiply(new THREE.Quaternion().setFromAxisAngle(ax, th));
  hoof.quaternion.copy(hoof.parent.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(want)); hoof.updateMatrixWorld(true);
  const hp = new THREE.Vector3().setFromMatrixPosition(hoof.matrixWorld);
  const v1 = M.clone().sub(S3), v2 = Ac.clone().sub(M), ang = 180 - v1.angleTo(v2) / D2R;      // 膝/肘內角（180＝打直）
  const up = Math.atan2(-v1.y, Math.hypot(v1.x, v1.z)) / D2R;      // 上臂/大腿往下傾角（0＝水平外撐，+＝往下）
  const fore = Math.atan2(v2.z, -v2.y) / D2R;
  const info = L.kind === 'front' ? { elbow: ang, carpusFlex: 0, fetlockE: th / D2R, humerus: up, forearm: fore, reach: clamped } : { stifle: ang, hock: 180, fetlockE: th / D2R, femur: up, tibia: fore, reach: clamped };
  const toe = L.toeLocal ? L.toeLocal.clone().applyMatrix4(hoof.matrixWorld) : hp;
  const n1 = v1.clone().normalize(), n2 = v2.clone().normalize();
  return { stance: tg.stance, s: tg.s, hoof: [hp.x, hp.y, hp.z], toe: [toe.x, toe.y, toe.z], dU: [n1.x, n1.y, n1.z], dL: [n2.x, n2.y, n2.z], target: tg.P, abd: beta / D2R, ...info };
}

function solveLeg(rig, G, key, ph) { return solveLegTg(rig, key, legTarget(rig, G, key, ph)); }
export function solveLegTg(rig, key, tg) {
  const L = rig.legs[key], B = rig.B;
  let scapA = 0;
  if (L.clav) {      // 肩胛骨前後擺（犬科）：用目標掌根相對肩的位置決定，先轉好再解腿
    const cb = B[L.clav], t0 = B[L.names[0]]; t0.updateWorldMatrix(true, false);
    const s0 = new THREE.Vector3().setFromMatrixPosition(t0.matrixWorld), Bz = pawBase(L, tg.P);
    const sh = scapShift(L, Bz[0], Bz[1], s0.z, s0.y); scapA = sh.a;
    const bw = cb.getWorldQuaternion(new THREE.Quaternion()), r = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -sh.a);
    cb.quaternion.copy(cb.parent.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(r).multiply(bw)); cb.updateMatrixWorld(true);
  }
  const top = B[L.names[0]]; top.updateWorldMatrix(true, false);
  const S3 = new THREE.Vector3().setFromMatrixPosition(top.matrixWorld);
  const S = [S3.z, S3.y];
  // 側向外張：腿平面以肩/髖為軸、沿身體前後軸傾斜 θ；彎曲仍在平面內（方向不變）
  const xNom = S3.x + (L.x[L.last] - L.x[0]);
  if (L.paw && tg.yaw) {      // 掌型腿轉向：錨點是腳趾 → 換算成「未轉向」的虛擬腳趾，掌繞掌根轉 yaw 後腳趾剛好落回錨點
    const vx = L.x[L.last] - L.x[L.last - 1], vz = L.pawLen * Math.sin(L.psiB - (tg.hoofPitch || 0) * PAW_PITCH * D2R), c = Math.cos(tg.yaw), sn = Math.sin(tg.yaw);
    const x1 = vx * c + vz * sn, z1 = -vx * sn + vz * c, tx = tg.x === undefined ? xNom : tg.x;
    tg = { ...tg, P: [tg.P[0] - z1 + vz, tg.P[1]], x: tx - x1 + vx };
  }
  if (L.plant && L.plantSum) {      // 水豚：腳跟抬起（以趾甲尖為軸）先在 3D 算好踝的位置（含腳掌轉向），之後的外張傾斜不再影響支點 → 轉彎時趾甲尖不滑
    const hp = (tg.hoofPitch || 0) * 1.6, sw = (tg.hoofW || 0) * (tg.plantLift ?? L.plantLift ?? 28), th = (tg.stance ? hp : hp + sw) * D2R;
    const [dz, dy] = L.toeD, dA = dz - (dz * Math.cos(th) + dy * Math.sin(th)), dAy = dy - (-dz * Math.sin(th) + dy * Math.cos(th)), yw = tg.yaw || 0;
    tg = { ...tg, P: [tg.P[0] + dA * Math.cos(yw), tg.P[1] + dAy], x: (tg.x === undefined ? xNom : tg.x) + dA * Math.sin(yw), _thFix: th };
  }
  if (L.ik3) return solveIK3(rig, L, tg, S3, xNom);      // 鱷魚：外撐腿用 3D 兩骨解（膝肘方向由極向量決定）
  const latMax = tg.latMax ?? 0.16; const eLat = tg.x === undefined ? 0 : Math.max(-latMax, Math.min(latMax, tg.x - xNom));
  let hDrop = S[1] - tg.P[1];
  let theta = Math.atan2(eLat, hDrop);
  if (tg._thFix !== undefined && eLat) {      // 水豚：外張傾斜後踝的高度會差 dx·sinθ（dx＝髖與踝的側向距離），先補回去
    const dxl = L.x[L.last] - L.x[0]; tg = { ...tg, P: [tg.P[0], tg.P[1] - dxl * Math.sin(theta)] }; hDrop = S[1] - tg.P[1]; theta = Math.atan2(eLat, hDrop); }
  if (eLat) tg = { ...tg, P: [tg.P[0], S[1] - Math.hypot(hDrop, eLat)] };
  if (tg.minD) { const dz0 = tg.P[0] - S[0], dy0 = tg.P[1] - S[1], d0 = Math.hypot(dz0, dy0); const md = tg.minD * L.seg.reduce((x, y) => x + y, 0);
    if (d0 < md && d0 > 1e-6) tg = { ...tg, P: [S[0] + dz0 / d0 * md, S[1] + dy0 / d0 * md] }; }
  let J2;   // 各關節 (z,y)
  let info = {};
  if (L.plant) {
    // 蹠行：腳跟抬起角 θ 以腳尖為軸；踝＝腳尖 − R(θ)·(腳尖−踝)。
    // 撐地末段 breakover 與擺盪起始要接得上（取兩者較大，不准單格跳）
    const hp = (tg.hoofPitch || 0) * 1.6, sw = (tg.hoofW || 0) * (tg.plantLift ?? L.plantLift ?? 28);
    // L.plantSum（水豚）：擺盪初段 breakover 漸退、擺盪抬腳角漸增，兩者相加（取較大值會先掉再升，腳掌一抖）
    const th = tg._thFix !== undefined ? tg._thFix : (tg.stance ? hp : L.plantSum ? hp + sw : Math.max(hp, sw)) * D2R;
    const [dz, dy] = L.toeD, tz = tg.P[0] + dz, ty = tg.P[1] + dy;
    const A = tg._thFix !== undefined ? tg.P : [tz - (dz * Math.cos(th) + dy * Math.sin(th)), ty - (-dz * Math.sin(th) + dy * Math.cos(th))];
    const sol = Rig.twoBone(S, A, L.seg[0], L.seg[1], L.kind === 'front' ? -1 : +1);
    J2 = [S, sol.M, sol.Pc]; tg = { ...tg, _th: th };
    const up = inclOf(sol.M[0] - S[0], sol.M[1] - S[1]), lo = inclOf(sol.Pc[0] - sol.M[0], sol.Pc[1] - sol.M[1]);
    info = L.kind === 'front' ? { elbow: 180 - Math.abs(up - lo) / D2R, carpusFlex: 0, fetlockE: th / D2R, humerus: up / D2R, forearm: lo / D2R, reach: sol.clamped }
      : { stifle: 180 - Math.abs(up - lo) / D2R, hock: 180, fetlockE: th / D2R, femur: up / D2R, tibia: lo / D2R, reach: sol.clamped };
  } else if (L.paw) {
    // 犬科掌型腿：撐地時掌平貼地（離地前以腳趾為軸、掌根上翻），擺盪時掌跟著前臂／蹠骨再屈 c。
    // 肘往後、膝往前，彎曲方向寫死；掌角與上方關節互相依賴 → 固定 6 次迭代（同輸入同輸出）。
    const front = L.kind === 'front', pl = L.pawLen, flex = (tg.c || 0) * D2R, k = (tg.k || 0) * D2R;
    const psiFlat = L.psiB - (tg.hoofPitch || 0) * PAW_PITCH * D2R, w = Math.min(1, Math.max(0, tg.hoofW || 0));
    const vr = front ? null : Rig.rearVirtual([0, L.seg[1], L.seg[2], 0], k, 0);
    let psi = psiFlat, G2;
    const geo = (psi) => {
      const Bp = [tg.P[0] - pl * dir2(psi)[0], tg.P[1] - pl * dir2(psi)[1]];
      if (front) { const sol = Rig.twoBone(S, Bp, L.seg[0], L.seg[1], -1); const low = inclOf(sol.Pc[0] - sol.M[0], sol.Pc[1] - sol.M[1]);
        return { J: [S, sol.M, sol.Pc], low, up: inclOf(sol.M[0] - S[0], sol.M[1] - S[1]), clamped: sol.clamped }; }
      const sol = Rig.twoBone(S, Bp, L.seg[0], vr.len, +1), Kn = sol.M, phi = inclOf(sol.Pc[0] - Kn[0], sol.Pc[1] - Kn[1]) - vr.a0;
      const T = [Kn[0] + L.seg[1] * dir2(phi)[0], Kn[1] + L.seg[1] * dir2(phi)[1]];
      const F = [T[0] + L.seg[2] * dir2(phi + k)[0], T[1] + L.seg[2] * dir2(phi + k)[1]];
      return { J: [S, Kn, T, F], low: phi + k, tib: phi, up: inclOf(Kn[0] - S[0], Kn[1] - S[1]), clamped: sol.clamped };
    };
    if (L.felid) { for (let it = 0; it < 24; it++) { G2 = geo(psi); if (w <= 0) break; psi = lerp(psi, lerp(psiFlat, G2.low + L.relB - flex, w), 0.5); } }      // 貓科掌較長：不阻尼會在兩個解之間來回跳（單格抽動）
    else for (let it = 0; it < 6; it++) { G2 = geo(psi); if (w <= 0) break; psi = lerp(psiFlat, G2.low + L.relB - flex, w); }
    if (w > 0) G2 = geo(psi);
    const base = G2.J[G2.J.length - 1], toe = [base[0] + pl * dir2(psi)[0], base[1] + pl * dir2(psi)[1]];
    J2 = [...G2.J, toe];
    const relNow = psi - G2.low;
    if (front) info = { elbow: 180 - Math.abs(G2.up - G2.low) / D2R, carpusFlex: (L.relB - relNow) / D2R, fetlockE: (L.psiB - psi) / D2R, humerus: G2.up / D2R, forearm: G2.low / D2R };
    else info = { stifle: 180 - Math.abs(G2.up - G2.tib) / D2R, hock: 180 - tg.k, fetlockE: (L.relB - relNow) / D2R, femur: G2.up / D2R, tibia: G2.tib / D2R };
    info.reach = G2.clamped; info.pawTilt = (L.psiB - psi) / D2R; if (L.clav) info.scap = scapA / D2R;
  } else if (L.n3) {
    // 4 節前腿（野鹿）：撐地時腕打直、長度由球節吸收；擺盪時腕往後彎（彎曲方向寫死），兩端漸變回擬合的球節
    const [a, b, p] = L.seg, d = Math.hypot(tg.P[0] - S[0], tg.P[1] - S[1]);
    const fit = Rig.fitFetlock(L.seg, d);
    let c, e, Cj, phiU, phiC, clamp = false;
    if (tg.stance) {
      c = 0; e = fit.e * D2R;      // 擬合失敗時 fit.e 已夾在極限：腿保持打直，蹄頂多差一點，不准瞬間彎腕
      const vr = Rig.front3Virtual(L.seg, 0, e);
      phiU = inclOf(tg.P[0] - S[0], tg.P[1] - S[1]) - vr.a0; phiC = phiU;
    } else {
      const w = tg.stance ? 1 : Math.sin(Math.PI * Math.min(1, Math.max(0, tg.s)));
      e = lerp(fit.e, tg.e, w) * D2R;
      const lv = [b + p * Math.sin(0) * 0, 0];
      const vx = b * dir2(0)[0] + p * dir2(e)[0], vy = b * dir2(0)[1] + p * dir2(e)[1], lowLen = Math.hypot(vx, vy), lowA = inclOf(vx, vy);
      const sol = Rig.twoBone(S, tg.P, a, lowLen, +1);
      const C0 = sol.M; phiU = inclOf(C0[0] - S[0], C0[1] - S[1]);
      phiC = inclOf(sol.Pc[0] - C0[0], sol.Pc[1] - C0[1]) - lowA; c = phiU - phiC; clamp = sol.clamped;
      if (c < 0) { c = 0; phiC = phiU; }       // 不准往前凸彎
      if (tg.cW !== undefined && tg.cW < 1) { c *= Math.max(0, tg.cW); phiC = phiU - c; }      // 漸變：腕彎量跟著放鬆程度增加，不准單格跳
    }
    const C = [S[0] + a * dir2(phiU)[0], S[1] + a * dir2(phiU)[1]];
    const F = [C[0] + b * dir2(phiC)[0], C[1] + b * dir2(phiC)[1]];
    const H = [F[0] + p * dir2(phiC + e)[0], F[1] + p * dir2(phiC + e)[1]];
    J2 = [S, C, F, H];
    info = { elbow: 180, carpusFlex: c / D2R, fetlockE: e / D2R, humerus: phiU / D2R, forearm: phiU / D2R, fitOk: fit.ok, reach: clamp || (tg.stance && !fit.ok ? (fit.e < 0 ? 1.01 : 0.99) : false) };
  } else if (L.kind === 'front') {
    const c = tg.c * D2R, e = tg.e * D2R;
    const vr = Rig.frontVirtual(L.seg, c, e);
    const sol = Rig.twoBone(S, tg.P, L.seg[0], vr.len, -1);
    const E = sol.M, P = sol.Pc;
    const phi = inclOf(P[0] - E[0], P[1] - E[1]) - vr.a0;
    const C = [E[0] + L.seg[1] * dir2(phi)[0], E[1] + L.seg[1] * dir2(phi)[1]];
    const F = [C[0] + L.seg[2] * dir2(phi - c)[0], C[1] + L.seg[2] * dir2(phi - c)[1]];
    const H = [F[0] + L.seg[3] * dir2(phi - c + e)[0], F[1] + L.seg[3] * dir2(phi - c + e)[1]];
    J2 = [S, E, C, F, H];
    const hum = inclOf(E[0] - S[0], E[1] - S[1]);
    info = { elbow: 180 - Math.abs(hum - phi) / D2R, carpusFlex: tg.c, fetlockE: tg.e, humerus: hum / D2R, forearm: phi / D2R };
    info.reach = sol.clamped;
  } else {
    const k = tg.k * D2R, e = tg.e * D2R;
    const vr = Rig.rearVirtual(L.seg, k, e);
    const sol = Rig.twoBone(S, tg.P, L.seg[0], vr.len, +1);
    const K = sol.M, P = sol.Pc;
    const phi = inclOf(P[0] - K[0], P[1] - K[1]) - vr.a0;
    const T = [K[0] + L.seg[1] * dir2(phi)[0], K[1] + L.seg[1] * dir2(phi)[1]];
    const F = [T[0] + L.seg[2] * dir2(phi + k)[0], T[1] + L.seg[2] * dir2(phi + k)[1]];
    const H = [F[0] + L.seg[3] * dir2(phi + k + e)[0], F[1] + L.seg[3] * dir2(phi + k + e)[1]];
    J2 = [S, K, T, F, H];
    const fem = inclOf(K[0] - S[0], K[1] - S[1]);
    info = { stifle: 180 - Math.abs(fem - phi) / D2R, hock: 180 - tg.k, fetlockE: tg.e, femur: fem / D2R, tibia: phi / D2R };
    info.reach = sol.clamped;
  }
  // 依序轉骨（各關節側向位置＝綁定值，跟著肩/髖平移，再整體外張 θ）
  const cT = Math.cos(theta), sT = Math.sin(theta);
  for (let i = 0; i < L.last; i++) {
    const dx = (L.x[i + 1] - L.x[0]), dy = J2[i + 1][1] - S[1];
    const tgt = new THREE.Vector3(S3.x + dx * cT - dy * sT, S[1] + dx * sT + dy * cT, J2[i + 1][0]);
    if (L.paw && i === L.last - 1 && tg.yaw) {      // 掌：轉向時以掌根為軸轉 yaw（撐地的掌朝向釘在世界）
      const bw = new THREE.Vector3().setFromMatrixPosition(B[L.names[i]].matrixWorld);
      tgt.sub(bw).applyAxisAngle(new THREE.Vector3(0, 1, 0), tg.yaw).add(bw); }
    aimBone(B[L.names[i]], B[L.names[i + 1]], tgt);
  }
  if (L.paw && tg.pawRoll) {      // 倒地：著地側的掌先反轉翻滾角，身體翻倒後掌仍平貼地（不用整個身體抬高）
    const pb = B[L.names[L.last - 1]], bw = pb.getWorldQuaternion(new THREE.Quaternion());
    const r = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), tg.pawRoll);
    pb.quaternion.copy(pb.parent.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(r).multiply(bw)); pb.updateMatrixWorld(true);
  }
  if (L.paw) {      // 腳趾（爪）跟著掌（綁定相對角）
    const hoof = B[L.names[L.last]]; hoof.updateMatrixWorld(true);
    const hp = new THREE.Vector3().setFromMatrixPosition(hoof.matrixWorld);
    return { stance: tg.stance, s: tg.s, hoof: [hp.x, hp.y, hp.z], target: tg.P, abd: theta / D2R, ...info };
  }
  // 蹄：撐地平貼，擺盪時漸變成「跟著繫骨」
  const hoof = B[L.names[L.last]], past = B[L.names[L.last - 1]];
  const flat = rig.bind[L.names[L.last]].wq.clone();
  const pitchQ = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0).applyAxisAngle(new THREE.Vector3(0, 1, 0), tg.yaw || 0), (L.plant ? 0 : (tg.hoofPitch || 0)) * D2R);
  flat.premultiply(pitchQ);
  if (tg.yaw) flat.premultiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), tg.yaw));
  if (tg.hoofRoll) flat.premultiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), tg.hoofRoll));      // 倒地：撐地蹄反轉身體翻滾量，翻完後仍平貼
  const pastW = past.getWorldQuaternion(new THREE.Quaternion());
  const rigid = pastW.clone().multiply(rig.bind[L.names[L.last - 1]].wq.clone().invert()).multiply(rig.bind[L.names[L.last]].wq);
  const want = L.plant ? flat.clone().premultiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0).applyAxisAngle(new THREE.Vector3(0, 1, 0), tg.yaw || 0), tg._th || 0))
    : flat.clone().slerp(rigid, tg.hoofW * 0.85);
  hoof.quaternion.copy(hoof.parent.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(want));
  hoof.updateMatrixWorld(true);
  const hp = new THREE.Vector3().setFromMatrixPosition(hoof.matrixWorld);
  return { stance: tg.stance, s: tg.s, hoof: [hp.x, hp.y, hp.z], target: tg.P, abd: theta / D2R, ...info };
}

// ---- 烤成 three.js AnimationClip（遊戲直接播放）
export function bakeClip(rig, G, plan, fps = 30, pre = 'ibex') {
  const n = Math.max(1, Math.round(G.T * fps)), names = Object.keys(rig.B);
  const times = [], tracks = {};
  for (const nm of names) tracks[nm] = { q: [], p: [] };
  for (let i = 0; i <= n; i++) {
    const t = i === n ? G.T : i * G.T / n;
    // 步態循環的末格沿用起始相位。
    applyPose(rig, G, plan, i === n ? 0 : t / G.T);
    times.push(t);
    for (const nm of names) { const b = rig.B[nm]; tracks[nm].q.push(...b.quaternion.toArray()); tracks[nm].p.push(...b.position.toArray()); }
  }
  const kt = [];
  for (const nm of names) {
    kt.push(new THREE.QuaternionKeyframeTrack(nm + '.quaternion', times, tracks[nm].q));
    if (nm === 'root') kt.push(new THREE.VectorKeyframeTrack(nm + '.position', times, tracks[nm].p));
  }
  // three.js 預設轉成單精度，保留原始時間才能精確對齊片段長度。
  for (const track of kt) track.times = new Float64Array(times);
  return new THREE.AnimationClip(pre + '_' + G.name, G.T, kt);
}

// 站立：四蹄踩穩不動，只有呼吸起伏與頭部
export const IDLE = {
  name: 'idle', idle: true, T: 3.0, stride: 0, duty: 1.0,
  strike: { LH: 0, LF: 0, RH: 0, RF: 0 },
  front: { zStrike: 0.07, lift: 0, carpusMax: 0, eStance: [26, 26, 26], eSwingMin: 0 },
  rear:  { zStrike: 0.03, lift: 0, kStance: [46, 46, 46], kSwingMax: 0, eStance: [26, 26, 26], eSwingMin: 0 },
  reach: 0.95, bob: 0.006, bobN: 1, headNod: 2.5, spine: 0,
};
export const SPRINT = { ...GALLOP, name: 'sprint', T: 0.40, stride: 2.75, duty: 0.24,
  front: { ...GALLOP.front, zStrike: 0.36, lift: 0.22 }, rear: { ...GALLOP.rear, zStrike: 0.40, lift: 0.20 }, headNod: 2.0, spine: 7.0 };
export const GAITS = { idle: IDLE, walk: WALK, trot: TROT, gallop: GALLOP, sprint: SPRINT };
// 依腿長等比縮放步態（動力相似：步幅、抬腳、落點 ∝ 腿長；週期 ∝ √腿長）。基準＝岩羊前腿 1.07
const BASE = JSON.parse(JSON.stringify(GAITS));
export function scaleGaits(rig, ref = 1.07, over = {}) {
  const s = rig.legLen / ref, ts = Math.sqrt(s);
  for (const k in BASE) {
    const G = GAITS[k], B0 = BASE[k];
    Object.assign(G, JSON.parse(JSON.stringify(B0)), over[k] || {});
    G.stride = B0.stride * s; G.T = B0.T * ts;
    for (const side of ['front', 'rear']) { G[side].zStrike = B0[side].zStrike * s; G[side].lift = B0[side].lift * s; Object.assign(G[side], (over[k] || {})[side] || {}); }
    for (const f of ['crouch', 'comp', 'bob']) if (G[f]) G[f] = B0[f] * s;
  }
  return s;
}

// ---- 犬科（灰狼）步態：直接給模型單位（狼前腿 肩→腕 0.54、掌 0.10），不走岩羊縮放。
// 依據：犬走路＝側序（LH→LF→RH→RF，duty ~0.6–0.7）；小跑＝對角（後腳略先於對角前腳，duty ~0.4，短騰空；狼最常用）；
// 奔跑＝旋轉式襲步 rotary gallop（LH→RH→RF→LF，收攏騰空在前腳離地後），脊椎屈伸大（收攏時拱背、伸展騰空時伸直）。
// 前腳 carpusMax＝擺盪時掌（腕）屈曲量；後腳 carpusMax＝擺盪時後掌屈曲量；kStance＝飛節（180−內角）。zStrike＝腳趾落點在肩/髖前方距離。
const cg = (o) => ({ reach: 0.965, bob: 0, bobN: 2, headNod: 0, spine: 0, spinePh: 0, crouch: 0, comp: 0, tail: 0, ...o });
export const CANID = {
  idle: cg({ name: 'idle', idle: true, T: 3.0, stride: 0, duty: 1.0, strike: { LH: 0, LF: 0, RH: 0, RF: 0 },
    front: { zStrike: 0.10, lift: 0, carpusMax: 0, eStance: [0, 0, 0], eSwingMin: 0 },
    rear: { zStrike: 0.02, lift: 0, kStance: [50, 50, 50], kSwingMax: 0, carpusMax: 0, eStance: [0, 0, 0], eSwingMin: 0 },
    reach: 0.95, bob: 0.004, bobN: 1, headNod: 1.5, tail: 4 }),
  walk: cg({ name: 'walk', T: 0.80, stride: 0.54, duty: 0.64, reach: 0.985, strike: { LH: 0.0, LF: 0.24, RH: 0.5, RF: 0.74 },
    front: { zStrike: 0.27, lift: 0.075, carpusMax: 62, eStance: [0, 0, 0], eSwingMin: 0 },
    rear: { zStrike: 0.20, lift: 0.06, kStance: [48, 50, 40], kSwingMax: 72, carpusMax: 22, eStance: [0, 0, 0], eSwingMin: 0 },
    bob: 0.006, headNod: 2.5, tail: 6 }),
  trot: cg({ name: 'trot', run: true, T: 0.46, stride: 0.90, duty: 0.42, reach: 0.985, strike: { LH: 0.0, RF: 0.03, RH: 0.5, LF: 0.53 },
    front: { zStrike: 0.28, lift: 0.10, carpusMax: 85, eStance: [0, 0, 0], eSwingMin: 0 },
    rear: { zStrike: 0.22, lift: 0.09, kStance: [48, 54, 40], kSwingMax: 84, kRet: 0.45, carpusMax: 32, eStance: [0, 0, 0], eSwingMin: 0 },
    crouch: 0.015, comp: 0.015, bobN: 2, headNod: 2.0, spine: 2.0, spinePh: 0.0, tail: 12 }),
  gallop: cg({ name: 'gallop', run: true, T: 0.40, stride: 1.30, duty: 0.30, reach: 0.985, strike: { LH: 0.0, RH: 0.09, RF: 0.42, LF: 0.52 },
    front: { zStrike: 0.32, lift: 0.13, carpusMax: 100, eStance: [0, 0, 0], eSwingMin: 0 },
    rear: { zStrike: 0.25, lift: 0.12, kStance: [48, 60, 38], kSwingMax: 96, kRet: 0.48, carpusMax: 40, eStance: [0, 0, 0], eSwingMin: 0 },
    crouch: 0.02, comp: 0.02, bobN: 1, headNod: 3.0, spine: 12.0, spinePh: -0.05, tail: 16 }),
  sprint: cg({ name: 'sprint', run: true, T: 0.36, stride: 1.70, duty: 0.25, reach: 0.985, strike: { LH: 0.0, RH: 0.08, RF: 0.41, LF: 0.50 },
    front: { zStrike: 0.33, lift: 0.14, carpusMax: 104, eStance: [0, 0, 0], eSwingMin: 0 },
    rear: { zStrike: 0.28, lift: 0.13, kStance: [48, 62, 36], kSwingMax: 100, kRet: 0.42, carpusMax: 44, eStance: [0, 0, 0], eSwingMin: 0 },
    crouch: 0.025, comp: 0.02, bobN: 1, headNod: 2.5, spine: 16.0, spinePh: -0.05, tail: 20 }),
};
// 依體型縮放步態表（距離 ×s，週期 ×√s）：猛虎、夜鉤猞沿用犬科表
export function scaleTable(table, s) {
  const o = JSON.parse(JSON.stringify(table)), r = Math.sqrt(s);
  for (const k in o) { const G = o[k]; G.T *= r; G.stride *= s; for (const f of ['crouch', 'comp', 'bob']) if (G[f]) G[f] *= s;
    for (const side of ['front', 'rear']) { G[side].zStrike *= s; G[side].lift *= s; } }
  return o;
}
export function setGaits(table) { for (const k in table) { const G = GAITS[k]; for (const f of Object.keys(G)) delete G[f]; Object.assign(G, JSON.parse(JSON.stringify(table[k]))); } }

export { legTarget, girdleLimit, bump, smooth, lerp, wrap, D2R };
