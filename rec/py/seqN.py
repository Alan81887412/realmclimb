#!/usr/bin/env python3
"""野牛遊戲內動作補錄（由 seqB.py 複製）。SC：a 走路 r 追擊奔跑 g 鬥牛衝（接回身再衝） q 回身再衝 o 角挑 k 後踢 z 撞暈 i 被打 j 倒地；GD＝鏡頭距離。
夜鉤猞遊戲內動作補錄：強制指定招式與狀態，逐格錄影。用法同 seq2：seq3.py <site> <outdir> tiger（環境變數 QS='?tiger=20'）"""
import sys, os
src = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'seq2.py')).read().split('\n')
exec('\n'.join(src[:56]))
INIT += '; { const d0 = Date.now(), b = (Math.floor(d0 / 1000 / 4608) * 4608 + 3000) * 1000, RN = Date.now.bind(Date); Date.now = () => b + (window.__t != null ? window.__t - (window.__tD0 ??= window.__t) : 0); }'      # 11-27 Q1：Date.now 跟著遊戲步進時間走（原本跟真實時鐘走，錄 20～30 分鐘會跨進下一段天氣，前後段亮度差到一倍）      # 錄影用：遊戲天氣照現實時鐘排雨（weather08），固定在每段的無雨時段，畫面亮度、野獸察覺距離每次都一樣
SETUP = SETUP.replace("new TH.MeshStandardMaterial({ color: 0x5f8a3c, roughness: 1 })", "new TH.MeshStandardMaterial({ color: 0xffffff, roughness: 1, map: (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'); x.fillStyle = '#5f8a3c'; x.fillRect(0, 0, 64, 64); x.fillStyle = '#527a33'; x.fillRect(0, 0, 32, 32); x.fillRect(32, 32, 32, 32); const t = new TH.CanvasTexture(c); t.wrapS = t.wrapT = TH.RepeatWrapping; t.repeat.set(60, 60); t.colorSpace = TH.SRGBColorSpace; window.__gtex = t; return t; })() })").replace("gm.position.set(px, py + 0.02, pz);", "gm.position.set(px, py + 0.02, pz); if (window.__gtex) window.__gtex.offset.set(px / 2, -pz / 2);")      # 錄影地面：2 公尺一格的棋盤格，格子固定在世界上（鏡頭跟著平移時看得出移動、腳有沒有滑）
SETUP = SETUP.replace('fy = root.rotation.y', 'fy = (window.__fyFix != null ? window.__fyFix : root.rotation.y)').replace("const m = v.model, root = m.root, fy =", "const m = v.model, root = m.root; let fy =").replace("px = root.position.x, py = root.position.y, pz = root.position.z;", "px = root.position.x, py = root.position.y, pz = root.position.z; if (m.lx && m.lx.stage) { const _p = m.lx.stage.getWorldPosition(new TH.Vector3()); px = _p.x; pz = _p.z; }")      # 11-27 N1：鏡頭對準外觀位置（stage；野牛 cuV 在命中停頓時外觀位置會比遊戲位置平順），和 seqQ 一樣      # FIXCAM：鏡頭方向固定在世界（看得到回身）          # 沿用 seq2 的 INIT／SETUP（確定性步進、棚拍鏡頭）
GD = float(os.environ.get('GD', '11'))
STATJS = r'''() => { const m = __v.model, X = m.lx; if (!X) return null; const st = X.stage, TH = st.position.constructor; const v = new TH(), out = { body: 1e9, head: 1e9, leg: 1e9, tail: 1e9, fleg: 1e9 };
  const legB = new Set(), headB = new Set(), tailB = new Set(), fB = new Set(); for (const L of X.LEGS) L.ch[0].traverse(o => { if (o.isBone) { legB.add(o); if (L.kind === 'F') fB.add(o); } }); const hd = X.root.getObjectByName('head'); if (hd) hd.traverse(o => { if (o.isBone) headB.add(o); }); const tl = X.root.getObjectByName('tail_01'); if (tl) tl.traverse(o => { if (o.isBone) tailB.add(o); });
  const gy = st.getWorldPosition(new TH()).y, sc = st.getWorldScale(new TH()).x;
  X.root.traverse(o => { if (!o.isSkinnedMesh) return; const g = o.geometry, SI = g.attributes.skinIndex, SW = g.attributes.skinWeight, bs = o.skeleton.bones;
    for (let i = 0; i < g.attributes.position.count; i += 7) { let k = 0; for (let q = 1; q < 4; q++) if (SW.getComponent(i, q) > SW.getComponent(i, k)) k = q; const b = bs[SI.getComponent(i, k)]; o.getVertexPosition(i, v); o.localToWorld(v); const y = (v.y - gy) / sc; const c = legB.has(b) ? 'leg' : headB.has(b) ? 'head' : tailB.has(b) ? 'tail' : 'body'; if (y < out[c]) out[c] = y; if (c === 'leg' && fB.has(b) && y < out.fleg) out.fleg = y; } });
  for (const k in out) out[k] = +out[k].toFixed(3); return out; }'''
HCLJS = r"""(() => { const X = __v.model.lx, TH = X.root.position.constructor, st = X.stage, v = new TH();      // 11-30 N5 HCL=1：兩支角尖到身體（非頭部骨頭的頂點＝鬃毛／肩）的最近距離 cm；角尖＝第一次呼叫時頭部頂點裡最往左／右外側的各 12 點
  const hd = X.root.getObjectByName('head'), hB = new Set(); hd.traverse(o => { if (o.isBone) hB.add(o); }); const legB = new Set(); for (const L of X.LEGS) L.ch[0].traverse(o => { if (o.isBone) legB.add(o); });
  let M = null; X.root.traverse(o => { if (o.isSkinnedMesh && !M) M = o; }); const g = M.geometry, SI = g.attributes.skinIndex, SW = g.attributes.skinWeight, bs = M.skeleton.bones, n = g.attributes.position.count;
  const dom = i => { let k = 0; for (let q = 1; q < 4; q++) if (SW.getComponent(i, q) > SW.getComponent(i, k)) k = q; return bs[SI.getComponent(i, k)]; };
  const P = i => { M.getVertexPosition(i, v); M.localToWorld(v); return st.worldToLocal(v.clone()); };
  if (!window.__hcI) { const H = []; for (let i = 0; i < n; i += 3) if (hB.has(dom(i))) H.push([i, P(i).x]); H.sort((a, b) => a[1] - b[1]); window.__hcI = [H.slice(0, 12).map(a => a[0]), H.slice(-12).map(a => a[0])];
    const B = []; for (let i = 0; i < n; i += 5) { const b = dom(i); if (!hB.has(b) && !legB.has(b)) B.push(i); } window.__hcB = B; }
  const BP = window.__hcB.map(P); return JSON.stringify(window.__hcI.map(I => { let m = 1e9; for (const i of I) { const p = P(i); for (const q of BP) { const d = p.distanceToSquared(q); if (d < m) m = d; } } return +(Math.sqrt(m) * 100).toFixed(1); })); })()"""
import json as _json
HMJS = None
if os.environ.get('HCM'):      # 11-30 N6 HCM=1: horn tip / horn distal part to mane surface (vertex indices from bisonHM.py, offline from the glb), world cm: [tipL, tipR, distL, distR, tipL->bodyMane, tipR->bodyMane]; L = ear.L
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); import bisonHM as _HM
    HMJS = "(() => { const I = " + _json.dumps({'T': _HM.TIP, 'D': _HM.DIST, 'MH': _HM.MH, 'MB': _HM.MB}) + r""", X = __v.model.lx, TH = X.root.position.constructor; let M = null; X.root.traverse(o => { if (o.isSkinnedMesh && !M) M = o; });
  const P = i => { const v = new TH(); M.getVertexPosition(i, v); return v.applyMatrix4(M.matrixWorld); }, MH = I.MH.map(P), MB = I.MB.map(P), MA = MH.concat(MB);
  const md = (A, B) => { let m = 1e9; for (const a of A) for (const b of B) { const d = a.distanceToSquared(b); if (d < m) m = d; } return +(Math.sqrt(m) * 100).toFixed(1); };
  const T = I.T.map(a => a.map(P)), D = I.D.map(a => a.map(P)); return JSON.stringify([md(T[0], MA), md(T[1], MA), md(D[0], MA), md(D[1], MA), md(T[0], MB), md(T[1], MB)]); })()"""
HVJS = None
if os.environ.get('HV'):      # 11-30 N6 HV=1: horn visibility in the side / d45 shot (same camera math as __shot): share of horn distal vertices (DIST) and tip vertices (TIP) not covered by other (non-horn) triangles, %: [side L dist, side L tip, side R dist, side R tip, d45 L dist, d45 L tip, d45 R dist, d45 R tip]
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); import bisonHM as _HM
    HVJS = "((GD) => { const I = " + _json.dumps({'T': _HM.TIP, 'D': _HM.DIST}) + r""", X = __v.model.lx, root = __v.model.root, TH = X.root.position.constructor; let M = null; X.root.traverse(o => { if (o.isSkinnedMesh && !M) M = o; });
  const g = M.geometry, n = g.attributes.position.count, idx = g.index.array, W = new Float32Array(n * 3), v = new TH();
  for (let i = 0; i < n; i++) { M.getVertexPosition(i, v); v.applyMatrix4(M.matrixWorld); W[3 * i] = v.x; W[3 * i + 1] = v.y; W[3 * i + 2] = v.z; }
  if (!window.__hvH) { window.__hvH = new Uint8Array(n); for (const a of [I.D, I.T]) for (const s of a) for (const i of s) window.__hvH[i] = 1;
    const ad = []; for (let t = 0; t < idx.length; t += 3) if (window.__hvH[idx[t]] || window.__hvH[idx[t + 1]] || window.__hvH[idx[t + 2]]) ad.push(t); window.__hvT = new Set(ad); }
  const fy = window.__fyFix != null ? window.__fyFix : root.rotation.y, px = root.position.x, py = root.position.y, pz = root.position.z, sc = root.scale.x, rt = [Math.cos(fy), -Math.sin(fy)], fw = [Math.sin(fy), Math.cos(fy)], s2 = Math.SQRT1_2, out = [];
  for (const view of ['side', 'd45']) { const dir = view === 'side' ? rt : [(fw[0] + rt[0]) * s2, (fw[1] + rt[1]) * s2], cp = [px + dir[0] * GD, py + 1.6 + GD * 0.04, pz + dir[1] * GD], tg = [px, py + 0.5 * sc, pz];
    let f = [tg[0] - cp[0], tg[1] - cp[1], tg[2] - cp[2]]; let l = Math.hypot(...f); f = f.map(a => a / l); let r = [f[1] * 0 - f[2] * 1, f[2] * 0 - f[0] * 0, f[0] * 1 - f[1] * 0]; l = Math.hypot(...r); r = r.map(a => a / l); const u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
    const S = new Float32Array(n * 3); for (let i = 0; i < n; i++) { const dx = W[3 * i] - cp[0], dy = W[3 * i + 1] - cp[1], dz = W[3 * i + 2] - cp[2], z = dx * f[0] + dy * f[1] + dz * f[2]; S[3 * i] = (dx * r[0] + dy * r[1] + dz * r[2]) / z; S[3 * i + 1] = (dx * u[0] + dy * u[1] + dz * u[2]) / z; S[3 * i + 2] = z; }
    for (const s of [0, 1]) { const all = I.D[s].concat(I.T[s]); let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; for (const i of all) { x0 = Math.min(x0, S[3 * i]); x1 = Math.max(x1, S[3 * i]); y0 = Math.min(y0, S[3 * i + 1]); y1 = Math.max(y1, S[3 * i + 1]); }
      const tri = []; for (let t = 0; t < idx.length; t += 3) { if (window.__hvT.has(t)) continue; const a = 3 * idx[t], b = 3 * idx[t + 1], c = 3 * idx[t + 2]; if (Math.max(S[a], S[b], S[c]) < x0 || Math.min(S[a], S[b], S[c]) > x1 || Math.max(S[a + 1], S[b + 1], S[c + 1]) < y0 || Math.min(S[a + 1], S[b + 1], S[c + 1]) > y1) continue; tri.push(a, b, c); }
      const vis = i => { const qx = S[3 * i], qy = S[3 * i + 1], qz = S[3 * i + 2] - 0.01; for (let k = 0; k < tri.length; k += 3) { const a = tri[k], b = tri[k + 1], c = tri[k + 2], d = (S[b + 1] - S[c + 1]) * (S[a] - S[c]) + (S[c] - S[b]) * (S[a + 1] - S[c + 1]); if (Math.abs(d) < 1e-12) continue;
          const w1 = ((S[b + 1] - S[c + 1]) * (qx - S[c]) + (S[c] - S[b]) * (qy - S[c + 1])) / d, w2 = ((S[c + 1] - S[a + 1]) * (qx - S[c]) + (S[a] - S[c]) * (qy - S[c + 1])) / d, w3 = 1 - w1 - w2; if (w1 < 0 || w2 < 0 || w3 < 0) continue; if (w1 * S[a + 2] + w2 * S[b + 2] + w3 * S[c + 2] < qz) return 0; } return 1; };
      const pc = A => Math.round(100 * A.reduce((a, i) => a + vis(i), 0) / A.length); out.push(pc(I.D[s]), pc(I.T[s])); } }
  return JSON.stringify(out); })"""
HSJS = None
if os.environ.get('HSV'):      # 11-30 N7 HSV=<JSON [[er,ep,hy,hr],...]>（度）：只量不改。每格對每組暫時把兩支角（ear.L +er／ear.R −er 繞前後軸、兩支 ep 繞左右軸）與頭（hy 繞上、hr 繞前後軸）多轉，量 d45 近側角（ear.L）投影長度 px、遠側角長度，量完還原
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); import bisonHM as _HM
    HSJS = "((GD, VS) => { const I = " + _json.dumps({'T': _HM.TIP, 'B': _HM.BASE}) + r""", X = __v.model.lx, root = __v.model.root, TH = X.root.position.constructor, QT = X.root.quaternion.constructor; let M = null; X.root.traverse(o => { if (o.isSkinnedMesh && !M) M = o; });
  const hd = X.root.getObjectByName('head'), eLb = X.root.getObjectByName('ear.L') || X.root.getObjectByName('earL'), eRb = X.root.getObjectByName('ear.R') || X.root.getObjectByName('earR'), q0 = [hd, eLb, eRb].map(b => b.quaternion.clone());
  const rq = new QT(); X.root.getWorldQuaternion(rq); const FW = new TH(0, 0, 1).applyQuaternion(rq), RT = new TH(-1, 0, 0).applyQuaternion(rq), UP = new TH(0, 1, 0);
  const rotW = (b, ax, a) => { if (!a) return; const q = new QT().setFromAxisAngle(ax, a * Math.PI / 180), wq = new QT(); b.getWorldQuaternion(wq); wq.premultiply(q); const pq = new QT(); b.parent.getWorldQuaternion(pq); b.quaternion.copy(pq.invert().multiply(wq)); b.updateMatrixWorld(true); };
  const P = i => { const v = new TH(); M.getVertexPosition(i, v); return v.applyMatrix4(M.matrixWorld); }, FP = 270 / Math.tan(20 * Math.PI / 180);
  const fy = window.__fyFix != null ? window.__fyFix : root.rotation.y, px = root.position.x, py = root.position.y, pz = root.position.z, sc = root.scale.x, rt = [Math.cos(fy), -Math.sin(fy)], fw = [Math.sin(fy), Math.cos(fy)], s2 = Math.SQRT1_2;
  const dir = [(fw[0] + rt[0]) * s2, (fw[1] + rt[1]) * s2], cp = [px + dir[0] * GD, py + 1.6 + GD * 0.04, pz + dir[1] * GD], tg = [px, py + 0.5 * sc, pz];
  let f = [tg[0] - cp[0], tg[1] - cp[1], tg[2] - cp[2]]; let l = Math.hypot(...f); f = f.map(a => a / l); let r = [-f[2], 0, f[0]]; l = Math.hypot(...r); r = r.map(a => a / l); const u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
  const pr = w => { const dx = w.x - cp[0], dy = w.y - cp[1], dz = w.z - cp[2], z = dx * f[0] + dy * f[1] + dz * f[2]; return [FP * (dx * r[0] + dy * r[1] + dz * r[2]) / z, FP * (dx * u[0] + dy * u[1] + dz * u[2]) / z]; };
  const c = A => { const S = A.map(i => pr(P(i))); return [S.reduce((a, q) => a + q[0], 0) / S.length, S.reduce((a, q) => a + q[1], 0) / S.length]; }, len = s => { const a = c(I.T[s]), b = c(I.B[s]); return +Math.hypot(a[0] - b[0], a[1] - b[1]).toFixed(1); };
  const out = []; for (const [er, ep, hy, hr] of VS) { rotW(hd, UP, hy || 0); rotW(hd, FW, hr || 0); rotW(eLb, FW, er || 0); rotW(eRb, FW, -(er || 0)); rotW(eLb, RT, ep || 0); rotW(eRb, RT, ep || 0); out.push([len(0), len(1)]);
    [hd, eLb, eRb].forEach((b, k) => b.quaternion.copy(q0[k])); hd.updateMatrixWorld(true); }
  return JSON.stringify(out); })"""
HQJS = None
if os.environ.get('HQ'):      # 11-30 N6 HQ=1: screen-space (960x540, fov 40, same camera as __shot) per view (side, d45) per horn (L, R): [px gap from tip to nearest mane vertex that is in front of the tip or less than HQD m behind it (HQD default 0.15), projected horn length px (base->tip centers)]
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); import bisonHM as _HM
    HQJS = "((GD, DB) => { const I = " + _json.dumps({'T': _HM.TIP, 'B': _HM.BASE, 'M': _HM.MH + _HM.MB + _HM.EH}) + r""", X = __v.model.lx, root = __v.model.root, TH = X.root.position.constructor; let M = null; X.root.traverse(o => { if (o.isSkinnedMesh && !M) M = o; });
  const P = i => { const v = new TH(); M.getVertexPosition(i, v); return v.applyMatrix4(M.matrixWorld); }, MW = I.M.map(P), TW = I.T.map(a => a.map(P)), BW = I.B.map(a => a.map(P)), FP = 270 / Math.tan(20 * Math.PI / 180);
  const fy = window.__fyFix != null ? window.__fyFix : root.rotation.y, px = root.position.x, py = root.position.y, pz = root.position.z, sc = root.scale.x, rt = [Math.cos(fy), -Math.sin(fy)], fw = [Math.sin(fy), Math.cos(fy)], s2 = Math.SQRT1_2, out = [];
  for (const view of ['side', 'd45']) { const dir = view === 'side' ? rt : [(fw[0] + rt[0]) * s2, (fw[1] + rt[1]) * s2], cp = [px + dir[0] * GD, py + 1.6 + GD * 0.04, pz + dir[1] * GD], tg = [px, py + 0.5 * sc, pz];
    let f = [tg[0] - cp[0], tg[1] - cp[1], tg[2] - cp[2]]; let l = Math.hypot(...f); f = f.map(a => a / l); let r = [-f[2], 0, f[0]]; l = Math.hypot(...r); r = r.map(a => a / l); const u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
    const pr = w => { const dx = w.x - cp[0], dy = w.y - cp[1], dz = w.z - cp[2], z = dx * f[0] + dy * f[1] + dz * f[2]; return [FP * (dx * r[0] + dy * r[1] + dz * r[2]) / z, FP * (dx * u[0] + dy * u[1] + dz * u[2]) / z, z]; };
    const MS = MW.map(pr);
    for (const s of [0, 1]) { const T = TW[s].map(pr), B = BW[s].map(pr), c = A => [A.reduce((a, q) => a + q[0], 0) / A.length, A.reduce((a, q) => a + q[1], 0) / A.length]; let m = 1e9;
      for (const t of T) for (const q of MS) if (q[2] < t[2] + DB) { const d = Math.hypot(q[0] - t[0], q[1] - t[1]); if (d < m) m = d; }
      const ct = c(T), cb = c(B); out.push(+m.toFixed(1), +Math.hypot(ct[0] - cb[0], ct[1] - cb[1]).toFixed(1)); } }
  return JSON.stringify(out); })"""
NZJS = r"""((GD) => { const X = __v.model.lx, root = __v.model.root, TH = X.root.position.constructor; let M = null; X.root.traverse(o => { if (o.isSkinnedMesh && !M) M = o; });      // 11-30 N8 NZ=1：鼻頭（第一次呼叫時頭部骨頭頂點裡最往前的 10 點，之後固定索引）在 side／d45 畫面的像素座標 [sx, sy, dx, dy]（960x540，同 __shot 鏡頭）
  const g = M.geometry, SI = g.attributes.skinIndex, SW = g.attributes.skinWeight, bs = M.skeleton.bones, n = g.attributes.position.count, P = i => { const v = new TH(); M.getVertexPosition(i, v); return v.applyMatrix4(M.matrixWorld); };
  const fy = window.__fyFix != null ? window.__fyFix : root.rotation.y, px = root.position.x, py = root.position.y, pz = root.position.z, sc = root.scale.x, rt = [Math.cos(fy), -Math.sin(fy)], fw = [Math.sin(fy), Math.cos(fy)], s2 = Math.SQRT1_2, FP = 270 / Math.tan(20 * Math.PI / 180);
  if (!window.__nzI) { const hB = new Set(); X.root.getObjectByName('head').traverse(o => { if (o.isBone) hB.add(o); }); const H = []; for (let i = 0; i < n; i++) { let k = 0; for (let q = 1; q < 4; q++) if (SW.getComponent(i, q) > SW.getComponent(i, k)) k = q; if (!hB.has(bs[SI.getComponent(i, k)])) continue; const w = P(i); H.push([i, w.x * fw[0] + w.z * fw[1] - 0.3 * Math.abs(w.y - py)]); } H.sort((a, b) => b[1] - a[1]); window.__nzI = H.slice(0, 10).map(a => a[0]); }
  const W = window.__nzI.map(P), c = new TH(); for (const w of W) c.add(w); c.multiplyScalar(1 / W.length); const out = [];
  for (const view of ['side', 'd45']) { const dir = view === 'side' ? rt : [(fw[0] + rt[0]) * s2, (fw[1] + rt[1]) * s2], cp = [px + dir[0] * GD, py + 1.6 + GD * 0.04, pz + dir[1] * GD], tg = [px, py + 0.5 * sc, pz];
    let f = [tg[0] - cp[0], tg[1] - cp[1], tg[2] - cp[2]]; let l = Math.hypot(...f); f = f.map(a => a / l); let r = [-f[2], 0, f[0]]; l = Math.hypot(...r); r = r.map(a => a / l); const u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
    const dx = c.x - cp[0], dy = c.y - cp[1], dz = c.z - cp[2], z = dx * f[0] + dy * f[1] + dz * f[2]; out.push(+(480 + FP * (dx * r[0] + dy * r[1] + dz * r[2]) / z).toFixed(1), +(270 - FP * (dx * u[0] + dy * u[1] + dz * u[2]) / z).toFixed(1)); }
  return JSON.stringify(out); })"""
def grab(page, name, k, D=None):
    D = D or GD
    if os.environ.get('STAT'): print('STAT', name, k, page.evaluate(STATJS), flush=True)
    if os.environ.get('NOFADE'): page.evaluate("() => { __v.model.root.traverse(o => { const ms = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : []; for (const M of ms) { const U = M.userData && M.userData.mfx; if (U && __w.st !== 6) { U.fade.value = 1; M.opacity = 1; } } }); }")      # 錄影用：關掉遊戲『大型野獸擋住鏡頭時變網點』的功能（錄影鏡頭不是遊戲鏡頭）
    for vw in ('side', 'd45'):
        u = page.evaluate("([a,b]) => window.__shot(a,b)", [vw, D]); open(f'{outd}/{name}_{vw}_{k:03d}.jpg', 'wb').write(base64.b64decode(u.split(',', 1)[1]))
WXJS = 'JSON.stringify(__v.model.lx.LEGS.map(L => { const X = __v.model.lx, TH = X.root.position.constructor, h = L.h.getWorldPosition(new TH()), t = L.t.getWorldPosition(new TH()), g = X.stage.getWorldPosition(new TH()).y; return [L.id, +h.x.toFixed(3), +h.z.toFixed(3), +(h.y - g).toFixed(3), +(t.y - g).toFixed(3), L.c && L.c.air ? 1 : 0, L.c && L.c.air ? +(L.c.u || 0).toFixed(2) : -1, +t.x.toFixed(3), +t.z.toFixed(3), ...(L.fin && L.fin.p ? (q => [+q.x.toFixed(3), +q.z.toFixed(3)])(X.stage.localToWorld(L.fin.p.clone())) : [0, 0]), ...(L.c && L.c.Wl ? [+L.c.Wl.x.toFixed(3), +L.c.Wl.z.toFixed(3)] : [0, 0]), L.dbg && L.dbg.err != null ? +L.dbg.err.toFixed(3) : -1]; }).concat([[+(__v.model.root.position.x).toFixed(3), +(__v.model.root.position.z).toFixed(3), +(__v.model.root.rotation.y * 57.3).toFixed(1), ...(p => [+p.x.toFixed(3), +p.z.toFixed(3)])(__v.model.lx.stage.getWorldPosition(new (__v.model.lx.root.position.constructor)()))]]))'      # 11-27 N1：每格腳掌根／趾尖世界座標（同 seqI 的 WX）
LAJS = "JSON.stringify((X => { const TH = X.root.position.constructor, W = b => b.getWorldPosition(new TH()), an = (a, b, c) => +(b.clone().sub(a).angleTo(c.clone().sub(b)) * 57.3).toFixed(1); return X.LEGS.map(L => { const P = [L.s, L.e, L.w, L.h, L.t].map(W); return [L.id, an(P[0], P[1], P[2]), an(P[1], P[2], P[3]), an(P[2], P[3], P[4]), +P[3].y.toFixed(3), +P[4].y.toFixed(3), +P[3].x.toFixed(3), +P[3].z.toFixed(3)]; }); })(__v.model.lx))"      # 11-27 N2：畫面上實際關節角（同 seqQ 的 LA；LD 是解算要的角度、限速前）：[腳, 第1-2節, 第2-3節, 第3-4節, 掌根y, 腳尖y, 掌根x, 掌根z]
RESET = "() => { const v = __v, w = __w, g = __game; w.st = 0; w.t = 0; w.target = null; w.M = null; w.mvc = 0; w.hp = w.hpMax || w.hp; __place(v.z); g.me.x = v.x; g.me.z = v.z - 60; }"
FORCE = """async ([name, dist, wd, sd, rd]) => { const C = await import('/js/core.js'), v = __v, w = __w, g = __game; g.me.x = v.x + Math.sin(v.f) * dist; g.me.z = v.z + Math.cos(v.f) * dist;
  w.target = 'self'; w.provoked = true; w.seen = {}; w.M = C.MOVES[name]; w.arg = 0; w.mvc = (w.M.i + 1); w.st = 2; w.t = 0; w.wd = wd; w.sd = sd; w.rd = rd; w.cd = 9; w.chain = null; return !!w.M; }"""
FORCEC = """async ([name, dist, wd, sd, rd, ch, st]) => { const C = await import('/js/core.js'), v = __v, w = __w, g = __game; g.me.x = v.x + Math.sin(v.f) * dist; g.me.z = v.z + Math.cos(v.f) * dist;
  w.target = 'self'; w.provoked = true; w.seen = {}; w.M = C.MOVES[name]; w.arg = 0; w.chain = ch ? ch.slice() : null; w.mvc = (w.M.i + 1) | (ch && ch.length ? 256 : 0); w.st = st || 2; w.t = 0; w.wd = wd; w.sd = sd; w.rd = rd; w.cd = 9; return !!w.M; }"""
port = random.randint(11900, 12400); srv = serve(port, site)
import hashlib; print('BUILD', hashlib.md5(open(os.path.join(site, 'js', 'lynxrig.js'), 'rb').read()).hexdigest()[:8], flush=True)      # 11-30 N5：run.log 印 build 號（＝bld.sh 的 BUILD_OK 號，rig.js 的 md5 前 8 碼）
with sync_playwright() as p:
    b = launch(p); ctx = b.new_context(viewport={'width': 960, 'height': 540}); route_cdn(ctx); ctx.add_init_script(INIT)
    page = ctx.new_page(); page.set_default_timeout(300000); errors = []; watch(page, 'p', errors)
    page.goto(f'http://127.0.0.1:{port}/index.html' + os.environ.get('QS', '')); page.wait_for_function('window.__game || document.getElementById("fatal")', timeout=300000)
    page.fill('#nameIn', '測試員'); page.click('#enterBtn'); page.wait_for_function('__game.input.creator === true'); page.click('#crDone'); page.wait_for_function('__game.input.started === true')
    print('setup', page.evaluate(SETUP, [typ, elite]), flush=True)
    page.evaluate("async () => { window.__fx = (await import('/js/actors.js')).fx; window.__hsM = 0; }")      # 11-27 N1：記下命中停頓（hitstop）有沒有發生，YAW 探針印出（驗證 hsR）
    adv = lambda: page.evaluate('() => { const h = window.__fx ? window.__fx.hitstop : 0; window.__hsM = Math.max(window.__hsM || 0, h); return window.__adv(); }'); J = page.evaluate
    J(RESET)
    for i in range(240): adv()
    def settle(n=90):
        J(RESET)
        for i in range(n): adv()
        for i in range(900):      # 11-27 雲端：新模型（含凍結引擎清單）是非同步載入，settle 完可能還沒建好；等到 lx 出現才開始錄
            if J('() => !!(window.__v && __v.model && __v.model.lx)'): break
            adv(); page.wait_for_timeout(20)
    def run(name, steps, every=4, each=None):
        k = 0
        for i in range(steps):
            if each: J(each)
            r = adv()
            if i % every == 0:
                if os.environ.get('PRST'): print('ST', name, k, r.get('st'), r.get('stT'), J('JSON.stringify([__v.model.lx && __v.model.lx.ctl.mode, +(__v.model.lx.INR.look||0).toFixed(1), +(__v.model.lx.INR.hk||0).toFixed(2), __v.model.lx.ctl.tA, __v.model.lx.RB.tail.length])'), flush=True)
                if os.environ.get('SPD'): print('SP', name, k, r.get('st'), r.get('sp'), r.get('run'), r.get('sc'), flush=True)
                if os.environ.get('YAW'): print('YW', name, k, J("JSON.stringify((() => { const X = __v.model.lx, T = X.root.quaternion.constructor, V3 = X.root.position.constructor, y = o => { const q = new T(); o.getWorldQuaternion(q); const f = new V3(0, 0, 1).applyQuaternion(q); return +(Math.atan2(f.x, f.z) * 57.3).toFixed(1); }; return [__w.st, +(__w.t||0).toFixed(2), y(X.stage), X.stage.parent ? y(X.stage.parent) : null, y(X.root), X.ctl.vyW != null ? +(X.ctl.vyW * 57.3).toFixed(1) : null, X.ctl.mode, X.ctl.sT != null ? +X.ctl.sT.toFixed(3) : null, X.ctl.hkT != null ? +X.ctl.hkT.toFixed(3) : null, +((X.INR && X.INR.dt) || 0).toFixed(4), +(window.__hsM || 0).toFixed(3) + (window.__hsM = 0), +(window.__rdt || 0).toFixed(4), +((X.ctl && X.ctl.vg) || 0).toFixed(2), X.ctl && X.ctl.cvD]; })())"), flush=True)
                if os.environ.get('WX'): print('WX', name, k, J(WXJS), flush=True)
                if os.environ.get('LD'): print('LD', name, k, J("JSON.stringify(__v.model.lx.LEGS.map(L => L.dbg ? [L.id, L.dbg.aE, L.dbg.aW, L.dbg.kA, L.dbg.df, L.dbg.fL, L.dbg.r] : [L.id]))"), flush=True)
                if os.environ.get('LA'): print('LA', name, k, J(LAJS), flush=True)
                if os.environ.get('DBGL'): print('DL', name, k, J("(() => { const a = window.__dbgLift || []; window.__dbgLift = []; return JSON.stringify([a, __v.model.lx.ctl.mode, __v.model.lx.ctl.rmI]); })()"), flush=True)      # 11-27 N2：上一格到這一格讓腳離地的記錄（網址加 &dbgL=1；同 seqI A3）
                if os.environ.get('HCL'): print('HC', name, k, J(HCLJS), flush=True)
                if HMJS: print('HM', name, k, J(HMJS), flush=True)      # 11-30 N6
                if HVJS: print('HV', name, k, J(HVJS + '(' + str(GD) + ')'), flush=True)      # 11-30 N6
                if HSJS and name == os.environ.get('HSS', 'o_hook'): print('HS', name, k, J(HSJS + '(' + str(GD) + ',' + os.environ['HSV'] + ')'), flush=True)      # 11-30 N7
                if os.environ.get('LG'): print('LG', name, k, J("""JSON.stringify((() => { const X = __v.model.lx, TH = X.root.position.constructor, gy = X.stage.getWorldPosition(new TH()).y, W = b => b.getWorldPosition(new TH()), an = (a, b, c) => { const u = b.clone().sub(a).normalize(), v = c.clone().sub(b).normalize(); return +(Math.acos(Math.max(-1, Math.min(1, u.dot(v)))) * 57.296).toFixed(1); };
  let M = null; X.root.traverse(o => { if (o.isSkinnedMesh && !M) M = o; }); const g = M.geometry, SI = g.attributes.skinIndex, SW = g.attributes.skinWeight, bs = M.skeleton.bones, n = g.attributes.position.count;
  if (!window.__lgI) { window.__lgI = X.LEGS.map(L => { const A = []; for (let i = 0; i < n; i += 2) { let k = 0; for (let q = 1; q < 4; q++) if (SW.getComponent(i, q) > SW.getComponent(i, k)) k = q; const b = bs[SI.getComponent(i, k)]; if (b === L.e || b === L.w) A.push(i); } return A; }); }
  const v = new TH(); return X.LEGS.map((L, j) => { const S = W(L.s), E = W(L.e), Wr = W(L.w), H = W(L.h), T = W(L.t); let mn = 1e9; let mx = 0, mz = 0; for (const i of window.__lgI[j]) { M.getVertexPosition(i, v); v.applyMatrix4(M.matrixWorld); if (v.y < mn) { mn = v.y; mx = v.x; mz = v.z; } }
    return [L.id, an(S, E, Wr), an(E, Wr, H), an(Wr, H, T), +((Wr.y - gy) * 100).toFixed(1), +((mn - gy) * 100).toFixed(1), +((T.y - gy) * 100).toFixed(1), +((S.y - gy) * 100).toFixed(1), L.kbD || null, +(Wr.x * 100).toFixed(2), +(Wr.z * 100).toFixed(2), +(mx * 100).toFixed(2), +(mz * 100).toFixed(2)]; }).concat([[+(X.root.position.y * 100).toFixed(2), +(new TH(0, 1, 0).applyQuaternion(X.root.quaternion).angleTo(new TH(0, 1, 0)) * 57.296).toFixed(2), +(X.ctl.bl || 0).toFixed(3), X.ctl.kdP ?? null]]); })())"""), flush=True)      # 11-30 N7 LG=1：每腳 [id, 肘/腕/球節 幾何彎角°（兩段方向夾角，0＝直）, 腕關節離地 cm, 前臂＋掌骨段皮膚最低點離地 cm, 趾骨離地 cm]＋[root.y cm, root 傾角°, 混合進度, kdP]（任何模式都量實際骨頭）；12-01 N9 每腳後面再加 [腕關節世界 x, z, 前臂＋掌骨皮膚最低點世界 x, z]（cm，量撐地點滑動）
                if HQJS: print('HQ', name, k, J(HQJS + '(' + str(GD) + ',' + os.environ.get('HQD', '0.15') + ')'), flush=True)      # 11-30 N6
                if os.environ.get('NZ'): print('NZ', name, k, J(NZJS + '(' + str(GD) + ')'), flush=True)      # 11-30 N8
                if os.environ.get('RV'): print('RV', name, k, J('(() => { const c = __v.model.lx.ctl, o = JSON.stringify(c.rvD || null); c.rvM = {}; return o; })()'), flush=True)      # 11-30 N8：倒地翻身探針（kdB.rv）
                if os.environ.get('HP'): print('HP', name, k, J("JSON.stringify((() => { const X = __v.model.lx, TH = X.root.position.constructor, g = X.stage.getWorldPosition(new TH()).y, h = X.root.getObjectByName('hips'), c = X.root.getObjectByName('chest'); return [h, c].map(b => +((b.getWorldPosition(new TH()).y - g) * 100).toFixed(1)); })())"), flush=True)      # 11-30 N6 HP=1: hips / chest bone height above ground, world cm
                if os.environ.get('BY'): print('BY', name, k, J('+((__v.model.lx.ctl.byD || 0) * 100).toFixed(2)'), flush=True)      # 11-30 N5：身體讓步量 cm（bYd）
                grab(page, name, k); k += 1
        print(name, 'frames', k, 'last', {a: r.get(a) for a in ('st', 'stT', 'd')}, flush=True)
    J('window.__dy = 0.2')
    SC = os.environ.get('SC', 'c,s,k,h,i,j').split(',')
    def chase(name, nmax):
        J('() => { const v = __v, w = __w, g = __game; g.me.x = v.x + Math.sin(v.f) * 34; g.me.z = v.z + Math.cos(v.f) * 34; w.st = 1; w.t = 0; w.target = "self"; w.provoked = true; w.cd = 9; w.seen = {}; }'); k = 0; ok = 0
        for i in range(1500):
            r = adv()
            if r.get('nomodel'): continue
            ok = ok + 1 if (r['st'] == 1 and r.get('sp', 0) > 0.7 * r.get('run', 9)) else 0
            if ok > 30 and i % 4 == 0:      # 11-27 N1：奔跑段也印腿資料（LD／WX／YAW），審核要的
                if os.environ.get('LD'): print('LD', name, k, J("JSON.stringify(__v.model.lx.LEGS.map(L => L.dbg ? [L.id, L.dbg.aE, L.dbg.aW, L.dbg.kA, L.dbg.df, L.dbg.fL, L.dbg.r] : [L.id]))"), flush=True)
                if os.environ.get('LA'): print('LA', name, k, J(LAJS), flush=True)
                if os.environ.get('WX'): print('WX', name, k, J(WXJS), flush=True)
                grab(page, name, k); k += 1
            if k >= nmax or r.get('d', 99) < 9: break
        print(name, 'frames', k, flush=True)
    if 'a' in SC: settle(); J('() => { const w = __w; w.wx = w.x; w.wz = w.z + 16; w.wanderT = 99; }'); run('a_walk', int(os.environ.get('AN', '720')), each='() => { __w.wanderT = 99; }')
    if 'r' in SC: settle(); chase('r_run', int(os.environ.get('RN', '40')))      # 11-27 N4：RN＝奔跑錄幾格（比對步態統計用）
    # 11-27 N4：MHOLD=1＝甩角／後踢招式結束後原地站穩（不接 AI 下一招／追擊），片尾錄得到動作停住。PHOLD＝甩角（o）、後踢（k）、倒地（j）出招前先原地站定幾步（settle 後還在閒晃、腳還在跨，出招第 1～3 格只剩一隻腳撐地）
    def face(deg):      # 11-30 N5：KFACE=o,j（逗號分隔段名）＝那些段出招前也先 face() 釘朝向站定（PHOLD 150 步在 N4_FA 後踢開頭還在跨步）      # 11-27 N1：固定出生朝向（每次錄影朝向隨機，衝的路線上有時有樹石＝撞暈，前後版本沒法比）；轉完先站定讓外觀朝向追上
        for _ in range(150): J("(f) => { const w = __w, v = __v; w.f = v.f = f; w.st = 0; w.t = 0; w.wanderT = 99; w.wx = w.x; w.wz = w.z; w.target = null; }", deg / 57.2958); adv()
    if 'g' in SC: settle(); os.environ.get('GF') and face(float(os.environ['GF'])); print('force gore', J(FORCEC, ['bison_gore', 12.0, 1.35, 1.15, 2.4, ['bison_regore'], 2])); os.environ.get('FIXCAM') and J('window.__fyFix = __v.model.root.rotation.y'); run('g_gore', int(os.environ.get('GN', '1000'))); J('window.__fyFix = null')
    if 'q' in SC: settle(); os.environ.get('FIXCAM') and J('window.__fyFix = __v.model.root.rotation.y'); print('force regore', J(FORCEC, ['bison_regore', -9.0, 1.0, 1.0, 1.1, None, 2])); run('q_regore', 420); J('window.__fyFix = null')
    if 'o' in SC: settle(); 'o' in os.environ.get('KFACE', '').split(',') and face(J('() => __v.f') * 57.2958); [J("() => { const w = __w; w.st = 0; w.t = 0; w.wanderT = 99; w.wx = w.x; w.wz = w.z; w.target = null; }") or adv() for _ in range(int(os.environ.get('PHOLD', '0')))]; print('force hook', J(FORCEC, ['bison_hook', 2.6, 0.72, 0.25, 0.75, None, 2])); os.environ.get('FIXCAM') and J('window.__fyFix = __v.model.root.rotation.y'); J('window.__mh = 0; window.__m4 = 0'); run('o_hook', 260, each=("() => { const w = __w; if (w.st === 4) window.__m4 = 1; if (window.__mh || (w.st !== 2 && w.st !== 3 && w.st !== 4) || (window.__m4 && w.st !== 4)) { window.__mh = 1; w.st = 0; w.wanderT = 99; w.wx = w.x; w.wz = w.z; w.target = null; } }" if os.environ.get('MHOLD') else None)); J('window.__fyFix = null')      # 11-27 探針：甩角後轉身其實每秒約 110°（有限速），是鏡頭跟著遊戲朝向（一格轉 20°）在甩，看起來像牛急轉；鏡頭固定在世界
    if 'k' in SC: settle(); 'k' in os.environ.get('KFACE', '').split(',') and face(J('() => __v.f') * 57.2958); [J("() => { const w = __w; w.st = 0; w.t = 0; w.wanderT = 99; w.wx = w.x; w.wz = w.z; w.target = null; }") or adv() for _ in range(int(os.environ.get('PHOLD', '0')))]; print('force buck', J(FORCEC, ['bison_buck', -2.6, 0.5, 0.22, 0.6, None, 2])); J('window.__mh = 0; window.__m4 = 0'); run('k_buck', 200, each=("() => { const w = __w; if (w.st === 4) window.__m4 = 1; if (window.__mh || (w.st !== 2 && w.st !== 3 && w.st !== 4) || (window.__m4 && w.st !== 4)) { window.__mh = 1; w.st = 0; w.wanderT = 99; w.wx = w.x; w.wz = w.z; w.target = null; } }" if os.environ.get('MHOLD') else None))
    if 'z' in SC and not os.environ.get('ZB'): settle(); print('force daze', J(FORCEC, ['bison_daze', 6.0, 0.1, 0.1, 2.6, None, 4])); run('z_daze', 340)
    if 'z' in SC and os.environ.get('ZB'):      # 11-27 N4：ZB=1 走遊戲真正的撞暈（beastai07.bump→setDaze：暈的 2.6 秒遊戲不移動野牛）；原本強制 RECOVER＋目標 6 公尺，暈的時候遊戲 AI 還在把牛往前推（每格 3～10cm＝暈著走路）。暈完原地站穩（不接追擊），錄到動作停住
        settle()
        face(J('() => __v.f') * 57.2958)      # 11-27 N4：朝向釘住 150 步（只設 st 0 時遊戲朝向還在飄，撞暈第 0～6 格外觀原地轉 23°）
        os.environ.get('FIXCAM') and J('window.__fyFix = __v.model.root.rotation.y')
        print('bump daze', J("async () => { const C = await import('/js/core.js'), B = await import('/js/beastai07.js'), w = __w; w.M = C.MOVES.bison_gore; w.st = 3; w.t = 0; return B.bump(w); }"))
        run('z_daze', int(os.environ.get('ZN', '400')), each="() => { const w = __w; if (!(w.st === 4 && w.M && w.M.id === 'bison_daze')) { w.st = 0; w.wanderT = 99; w.wx = w.x; w.wz = w.z; w.target = null; } }")
        J('window.__fyFix = null')
    if 'l' in SC:      # 11-27 N4：n07 待機。玩家放 60 公尺外、不強制任何狀態（舊的 w 段強制 st 8 遊戲下一步就改回 0）；先站定 150 步讓外觀朝向追上，再錄 LN 步
        settle()
        for _ in range(int(os.environ.get('IHOLD', '150'))): J("() => { const w = __w; w.st = 0; w.t = 0; w.wanderT = 99; w.wx = w.x; w.wz = w.z; w.target = null; }"); adv()
        os.environ.get('FIXCAM') and J('window.__fyFix = __v.model.root.rotation.y')
        run('l_idle', int(os.environ.get('LN', '300')), each="() => { const w = __w; w.st = 0; w.wanderT = 99; w.wx = w.x; w.wz = w.z; w.target = null; }")
        J('window.__fyFix = null')
    if 'w' in SC: settle(); face(J('() => __w.f') * 57.2958); J("() => { window.__t8 = 0; }"); run('w_warn', int(os.environ.get('WN', '300')), each="() => { const w = __w, v = __v; window.__t8 += 1 / 120; w.st = 8; w.t = window.__t8; v.st = 8; v.stT = window.__t8; w.target = null; }")      # 11-27 N1 查到：野牛 temper＝neutral，遊戲裡沒有警告狀態（只有 territorial 會進 st 8）；這段強制 st＝8 下一步就被遊戲改回 0，錄到的其實是待機（探針 mode＝idle）。維持原樣（審核看的「警告」就是待機）
    if 'i' in SC: settle(); J("() => { window.__t8 = 0; }"); os.environ.get('FIXCAM') and J('window.__fyFix = __v.model.root.rotation.y');      # 11-27 N1：被打段鏡頭固定在世界（原本跟著遊戲朝向轉，結尾看起來被拖著轉）
    if 'i' in SC:
        for _ in range(int(os.environ.get('IHOLD', '150'))): J("() => { const w = __w; w.st = 0; w.t = 0; w.wanderT = 99; w.wx = w.x; w.wz = w.z; w.target = null; }"); adv()      # 11-27 N1：被打前先站定 1.25 秒（settle 後還在閒晃轉向，外觀朝向落後遊戲朝向 130°，被打整段看起來在原地轉）
        J("() => { window.__t8 = 0; }"); os.environ.get('FIXCAM') and J('window.__fyFix = __v.model.root.rotation.y')
        run('i_stagger', int(os.environ.get('IN', '180')), each="() => { const w = __w, v = __v; window.__t8 += 1 / 120; if (window.__t8 < 0.9) { w.st = 5; w.t = window.__t8; w.stagDur = 1.0; v.st = 5; v.stT = window.__t8; } else { w.st = 0; w.wanderT = 99; w.wx = w.x; w.wz = w.z; w.target = null; } }")      # 11-27 N1：被打結束後原地站穩（不接 AI 閒晃轉向），錄到動作停住
        J('window.__fyFix = null')
    if 'j' in SC: settle(); 'j' in os.environ.get('KFACE', '').split(',') and face(J('() => __v.f') * 57.2958); [J("() => { const w = __w; w.st = 0; w.t = 0; w.wanderT = 99; w.wx = w.x; w.wz = w.z; w.target = null; }") or adv() for _ in range(int(os.environ.get('PHOLD', '0')))]; J("() => { const w = __w; w.hp = 0; w.st = 6; w.t = 0; }"); run('j_dead', int(os.environ.get('JN', '200')))      # 11-30 N7 JN＝倒地段步數（預設 200＝50 格）
    if os.environ.get('RB'): print('RB', J('JSON.stringify(__v.model.lx && __v.model.lx.RB)'), flush=True)
    print('lynx', J('JSON.stringify({bad: window.__lynx20 && __lynx20.bad(), mode: __v.model.lx && __v.model.lx.mode})'), 'errs', errors[:5], flush=True)
    b.close()
