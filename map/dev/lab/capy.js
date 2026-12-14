// 水豚（capy）：半蹠行、短腿。用蹠行（plant）腿：只解到腕／踝兩骨，腳掌（含趾）剛體平貼地面。
// 骨名對應（左右命名不對稱，逐一核對綁定位置與蒙皮後決定）：
//   前腳：肩 frontUpr → 肘 frontLwr → 腕 frontHorselink（frontLeg_04/_05 與前臂共線，當前臂剛體；腳掌＝frontHorselink 以下）
//   後腳：髖 rearUpr → 膝 → 踝（飛節）rearHorselink（腳＝rearHorselink 以下：腳跟、腳掌、三趾）
//     膝：右 rearLwr.R、左 rearLeg.L_01（兩者綁定位置對稱；右 rearLeg.R_02／左 rearLwr.L 是大腿前側蒙皮骨，
//         底下掛著大腿後側的 rearLeg_09/_08，讓它們跟股骨一起動，大腿肉才不會跟著小腿轉）
export const CAPY_LEGS = {
  LF: ['frontUprL', 'frontLwrL', 'frontHorselinkL'], RF: ['frontUprR', 'frontLwrR', 'frontHorselinkR'],
  LH: ['rearUprL', 'rearLegL_01', 'rearHorselinkL'], RH: ['rearUprR', 'rearLwrR', 'rearHorselinkR'],
};

// 水豚腳掌設定（只影響水豚）：
// - 腳跟抬起的支點改在腳掌網格「最前、最低」的點（趾甲尖底），原本用腳趾骨關節當支點，趾甲在關節前下方，腳跟一抬趾甲就插進地裡
// - plantSum／plantP0：腳掌抬起角在撐地末段→擺盪之間連續，不先掉再升
export function capySetup(rig, mesh, plantLift = 28) {
  rig.plantP0 = true; rig.plantSmooth = 1.1; rig.deathNoBounce = true; rig.deathDownLead = 0.2; rig.deathMono = true;
  const g = mesh.geometry, pos = g.attributes.position, si = g.attributes.skinIndex, sw = g.attributes.skinWeight, v = new (rig.bind.root.wp.constructor)();
  mesh.updateMatrixWorld(true);
  const own = {}; mesh.skeleton.bones.forEach((b, i) => { for (const k in rig.legs) { const L = rig.legs[k], a = rig.B[L.names[L.last]]; let p = b; while (p) { if (p === a) own[i] = k; p = p.parent; } } });
  const pts = { LF: [], RF: [], LH: [], RH: [] };
  for (let i = 0; i < pos.count; i++) { let b = -1, bw = 0; for (let k = 0; k < 4; k++) { const w = sw.getComponent(i, k); if (w > bw) { bw = w; b = si.getComponent(i, k); } }
    if (!own[b]) continue; mesh.getVertexPosition(i, v); v.applyMatrix4(mesh.matrixWorld); pts[own[b]].push([v.y, v.z, i]); }
  const info = {};
  for (const k in rig.legs) { const L = rig.legs[k], A = rig.bind[L.names[L.last]].wp, P = pts[k];
    const ymin = Math.min(...P.map(p => p[0]));
    let best = null; for (const p of P) if (p[0] < ymin + 0.012 && (!best || p[1] > best[1])) best = p;
    L.toeD = [best[1] - A.z, best[0] - A.y]; L.pivotV = best[2]; L.plantLift = plantLift; L.plantSum = true; info[k] = L.toeD.map(x => +x.toFixed(3)); }
  return info;
}

// 步態：沿用岩羊表依腿長縮放（前腳肩→腕 0.587／岩羊 1.07），再改水豚自己的部分
// 奔跑：水豚腿短身長，照岩羊縮放的步幅（1.13）後腳要伸到極限 → 步幅縮到 0.95、週期 0.325（自然速度 2.92）；
// 落腳順序改成齧齒類常見的半跳躍式（兩後腳幾乎同時、前腳一前一後）。不做衝刺：岩羊衝刺表縮放後步幅 1.51，後腳撐地 19～23 格伸到極限。
export const CAPY_OV = { walk: { bo: 0.62 }, trot: { bo: 0.58, boA: 15 },
  gallop: { bo: 0.5, boA: 12, stride: 0.95, T: 0.325, duty: 0.3, strike: { LH: 0.0, RH: 0.06, LF: 0.40, RF: 0.50 } } };
export function capyGaits(GAITS, ov = CAPY_OV) {
  const merge = (a, b) => { for (const k in b) { if (b[k] && typeof b[k] === 'object' && !Array.isArray(b[k])) merge(a[k] = a[k] || {}, b[k]); else a[k] = b[k]; } };
  for (const g in ov) if (GAITS[g]) merge(GAITS[g], JSON.parse(JSON.stringify(ov[g])));
}
