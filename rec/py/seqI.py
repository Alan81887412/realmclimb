#!/usr/bin/env python3
"""岩羊遊戲內動作補錄（由 seqN.py 複製）。SC：a 走路 f 逃跑奔跑 m 下坡衝撞 b 連頂（兩下） l 崖上站著 i 被打 j 倒地；GD＝鏡頭距離。
夜鉤猞遊戲內動作補錄：強制指定招式與狀態，逐格錄影。用法同 seq2：seq3.py <site> <outdir> tiger（環境變數 QS='?tiger=20'）"""
import sys, os, json
src = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'seq2.py')).read().split('\n')
exec('\n'.join(src[:56]))
INIT += '; { const d0 = Date.now(), b = (Math.floor(d0 / 1000 / 4608) * 4608 + 3000) * 1000, RN = Date.now.bind(Date); Date.now = () => b + (window.__t != null ? window.__t - (window.__tD0 ??= window.__t) : 0); }'      # 11-27 Q1：Date.now 跟著遊戲步進時間走（原本跟真實時鐘走，錄 20～30 分鐘會跨進下一段天氣，前後段亮度差到一倍）      # 錄影用：遊戲天氣照現實時鐘排雨（weather08），固定在每段的無雨時段，畫面亮度、野獸察覺距離每次都一樣
DET = os.environ.get('DET', '1') != '0'      # 12-01 A10：確定性錄影改照果脊猴 M4 的 seqM DET 做法（兩邊一致；預設開，DET=0 關）：Date.now 基準固定、載入到 SETUP 前不跑真實時間畫格（INIT 接管 rAF）、等模型只跑極小 dt＋獨立亂數畫格並補到 12 的倍數、每步開頭重設主亂數種子、其他野獸搬到 3km 外；頁面 wait_for_function 一律加 polling
if DET:
    INIT = INIT.replace('b = (Math.floor(d0 / 1000 / 4608) * 4608 + 3000) * 1000', 'b = (1764547200 + 3000) * 1000')
    INIT += '; window.__q = []; window.requestAnimationFrame = cb => { window.__q.push(cb); return 1; }; { let s2 = 424242; window.__rW = () => { s2 |= 0; s2 = s2 + 0x6D2B79F5 | 0; let t = Math.imul(s2 ^ s2 >>> 15, 1 | s2); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; } { let s3 = 7; Math.random = () => { s3 |= 0; s3 = s3 + 0x6D2B79F5 | 0; let t = Math.imul(s3 ^ s3 >>> 15, 1 | s3); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; window.__fN = 0; window.__rseed = n => { s3 = Math.imul(n + 1, 0x9E3779B1) | 0; }; }'
else:
    INIT += '; window.__rs = 7; Math.random = () => { let s = window.__rs | 0; s = s + 0x6D2B79F5 | 0; window.__rs = s; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };'      # 12-01 A10：亂數狀態放在 window.__rs（fx.js 等模組載入時就抓走 Math.random，原本的閉包狀態重設不到；DRES 設 __rs＝全部模組一起重設）
SETUP = SETUP.replace("new TH.MeshStandardMaterial({ color: 0x5f8a3c, roughness: 1 })", "new TH.MeshStandardMaterial({ color: 0xffffff, roughness: 1, map: (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'); x.fillStyle = '#5f8a3c'; x.fillRect(0, 0, 64, 64); x.fillStyle = '#527a33'; x.fillRect(0, 0, 32, 32); x.fillRect(32, 32, 32, 32); const t = new TH.CanvasTexture(c); t.wrapS = t.wrapT = TH.RepeatWrapping; t.repeat.set(60, 60); t.colorSpace = TH.SRGBColorSpace; window.__gtex = t; return t; })() })").replace("gm.position.set(px, py + 0.02, pz);", "gm.position.set(px, py + 0.02, pz); if (window.__gtex) window.__gtex.offset.set(px / 2, -pz / 2);")      # 錄影地面：2 公尺一格的棋盤格，格子固定在世界上（鏡頭跟著平移時看得出移動、腳有沒有滑）
if os.environ.get('TGND'):      # 11-27 D2 TGND=1：錄影地面改成照真實地形起伏的棋盤格（原本是身體中心高度的平面；錄影點有 5% 橫坡，上坡側的蹄看起來浮空、下坡側插進棋盤）      # 12-01 A8：照 seqD（rv38：i05 釘點在坡地，棋盤平面放在遊戲位置 +2cm，下坡側的蹄看起來陷進棋盤）
    INIT += '; window.__TGon = true;'
    SETUP = SETUP.replace("window.__shot = (view, D) =>", """if (window.__TGon) { const CH = (await import('/js/core.js')).height; window.__CHf = CH; const N = 120, geo = new TH.PlaneGeometry(1, 1, N, N); geo.rotateX(-Math.PI / 2); const pos = geo.attributes.position, uv = geo.attributes.uv, base = []; for (let i = 0; i < pos.count; i++) base.push([pos.getX(i), pos.getZ(i)]);
    const tex = window.__gtex.clone(); tex.repeat.set(1, 1); tex.offset.set(0, 0); tex.needsUpdate = true; const mesh = new TH.Mesh(geo, new TH.MeshStandardMaterial({ color: 0xffffff, roughness: 1, map: tex })); mesh.receiveShadow = true; window.__TGm = mesh; let last = null; const f = t => Math.sign(t) * 60 * (2 * Math.abs(t)) ** 2;
    window.__TG = (px, pz) => { if (!last || Math.hypot(px - last[0], pz - last[1]) > 0.25) { last = [px, pz]; for (let i = 0; i < pos.count; i++) { const x = px + f(base[i][0]), z = pz + f(base[i][1]); pos.setXYZ(i, x, CH(x, z) + 0.003, z); uv.setXY(i, x / 2, -z / 2); } pos.needsUpdate = true; uv.needsUpdate = true; geo.computeVertexNormals(); geo.computeBoundingSphere(); } return mesh; }; }
  window.__shot = (view, D) =>""",1).replace("W.scene.add(gm);", "if (window.__TG) W.scene.add(window.__TG(px, pz)); else W.scene.add(gm);").replace("W.scene.remove(gm);", "W.scene.remove(gm); if (window.__TGm) W.scene.remove(window.__TGm);")
SETUP = SETUP.replace('fy = root.rotation.y', 'fy = (window.__fyFix != null ? window.__fyFix : root.rotation.y)').replace('px = root.position.x, py = root.position.y, pz = root.position.z;', 'px0 = root.position.x, py = root.position.y, pz0 = root.position.z, _sp = (window.__stcam && m.lx && m.lx.stage) ? m.lx.stage.getWorldPosition(new TH.Vector3()) : null, px = _sp ? _sp.x : px0, pz = _sp ? _sp.z : pz0;')      # 11-27 A4：STCAM=1 鏡頭對準外觀位置 stage（照 seqD／seqQ；命中停頓、逃跑轉身時外觀和遊戲位置不同，原本鏡頭跟遊戲位置，畫面上看起來整隻滑一段再拉回）      # FIXCAM：鏡頭方向固定在世界（看得到回身）          # 沿用 seq2 的 INIT／SETUP（確定性步進、棚拍鏡頭）
SETUP = SETUP.replace('py = root.position.y, pz0', 'py = window.__camW ? window.__camW[1] : root.position.y, pz0').replace('px = _sp ? _sp.x : px0, pz = _sp ? _sp.z : pz0;', 'px = window.__camW ? window.__camW[0] : _sp ? _sp.x : px0, pz = window.__camW ? window.__camW[2] : _sp ? _sp.z : pz0;')      # 12-01 A8 CAMW=公尺：i 段鏡頭位置整段固定在世界（第 0 格外觀位置往逃跑方向 CAMW 公尺；rv38：STCAM 在被打→逃跑交接跳 0.75m）
if DET: SETUP = SETUP.replace('window.__q = [];', 'window.__q = window.__q || [];')      # 12-01 A10（照 M4）：保留遊戲排進去的那個畫格回呼
GD = float(os.environ.get('GD', '11'))
STATJS = r'''() => { const m = __v.model, X = m.lx; if (!X) return null; const st = X.stage, TH = st.position.constructor; const v = new TH(), out = { body: 1e9, head: 1e9, leg: 1e9, tail: 1e9, fleg: 1e9 };
  const legB = new Set(), headB = new Set(), tailB = new Set(), fB = new Set(); for (const L of X.LEGS) L.ch[0].traverse(o => { if (o.isBone) { legB.add(o); if (L.kind === 'F') fB.add(o); } }); const hd = X.root.getObjectByName('head'); if (hd) hd.traverse(o => { if (o.isBone) headB.add(o); }); const tl = X.root.getObjectByName('tail_01'); if (tl) tl.traverse(o => { if (o.isBone) tailB.add(o); });
  const gy = st.getWorldPosition(new TH()).y, sc = st.getWorldScale(new TH()).x;
  X.root.traverse(o => { if (!o.isSkinnedMesh) return; const g = o.geometry, SI = g.attributes.skinIndex, SW = g.attributes.skinWeight, bs = o.skeleton.bones;
    for (let i = 0; i < g.attributes.position.count; i += 7) { let k = 0; for (let q = 1; q < 4; q++) if (SW.getComponent(i, q) > SW.getComponent(i, k)) k = q; const b = bs[SI.getComponent(i, k)]; o.getVertexPosition(i, v); o.localToWorld(v); const y = (v.y - gy) / sc; const c = legB.has(b) ? 'leg' : headB.has(b) ? 'head' : tailB.has(b) ? 'tail' : 'body'; if (y < out[c]) out[c] = y; if (c === 'leg' && fB.has(b) && y < out.fleg) out.fleg = y; } });
  for (const k in out) out[k] = +out[k].toFixed(3); return out; }'''
def grab(page, name, k, D=None):
    if os.environ.get('GTL'): print('GT', name, k, page.evaluate("() => JSON.stringify(__v.model.lx && __v.model.lx.ctl.gTd || null)"), flush=True)      # 12-01 A19 GTL=1：每格印 OPT.gTpl 模板相位／目標角
    if os.environ.get('LD'): print('LD', name, k, page.evaluate("JSON.stringify(__v.model.lx.LEGS.map(L => L.dbg ? [L.id, L.dbg.aE, L.dbg.aW, L.dbg.kA] : [L.id]))"), flush=True)      # 每條腿 [id, 肘/膝變化角 aE, 腕/飛節變化角 aW, 撐地權重 kA]
    if os.environ.get('TX'): print('TX', name, k, page.evaluate("JSON.stringify(__v.model.lx.LEGS.map(L => { const p = __v.model.lx.T.wp(L.h), q = p.clone().sub(__v.model.lx.T.wp(__v.model.lx.root)), A = __v.model.lx.T.axes(); return [L.id, +q.dot(A.right).toFixed(3), +q.dot(A.fwd).toFixed(3), +p.y.toFixed(3), L.c && L.c.air ? +(L.c.u || 0).toFixed(2) : -1]; }))"), flush=True)      # 每隻腳掌根相對身體的左右（右為正）、前後位置（stage 尺度）
    if os.environ.get('QJ'): print('QJ', name, k, page.evaluate("(() => { const X = __v.model.lx, P = window.__pq || (window.__pq = {}); return JSON.stringify(X.LEGS.map(L => { const o = [L.id]; [L.e, L.w].forEach((b, j) => { const key = L.id + j, q = b.quaternion; o.push(P[key] ? +(P[key].angleTo(q) * 57.3).toFixed(1) : 0); P[key] = q.clone(); }); return o; })); })()"), flush=True)      # 實際骨頭（解算＋角速度上限之後）肘／腕（膝／飛節）這一格和上一格的局部旋轉差（度）
    if os.environ.get('LD2'): print('LD2', name, k, page.evaluate("JSON.stringify(__v.model.lx.LEGS.map(L => [L.id, L.dbg && L.dbg.r, L.dbg && L.dbg.phi, L.dbg && L.dbg.fl, L.dbg && L.dbg.up, L.fin && L.fin.p ? +L.fin.p.y.toFixed(3) : null, L.c ? +(L.c.h || 0).toFixed(3) : null]))"), flush=True)      # [id, r 伸長比, phi, fl 額外彎曲, up 著地修正抬高, 解算目標掌根高度 fin.p.y, 步態抬腳高度 c.h]
    if os.environ.get('HSP'): print('HS', name, k, page.evaluate('() => [+(window.__hs || 0).toFixed(3), +(window.__gt / 1000).toFixed(3), +(__v.stT || 0).toFixed(3), __v.st, +__v.x.toFixed(3), +__v.z.toFixed(3), +((__v.model.lx && __v.model.lx.ctl.cuL) || 0).toFixed(3), (q => +(Math.atan2(2 * (q.w * q.y + q.x * q.z), 1 - 2 * (q.y * q.y + q.x * q.x)) * 57.3).toFixed(1))(__v.model.lx.stage.getWorldQuaternion(new __v.model.lx.root.quaternion.constructor())), +(__v.model.root.rotation.y * 57.3).toFixed(1)]'), flush=True)      # 最後兩個：外觀朝向（stage 世界 yaw）、遊戲邏輯朝向
    if os.environ.get('WX'): print('WX', name, k, page.evaluate("JSON.stringify(__v.model.lx.LEGS.map(L => { const X = __v.model.lx, TH = X.root.position.constructor, h = L.h.getWorldPosition(new TH()), t = L.t.getWorldPosition(new TH()), g = X.stage.getWorldPosition(new TH()).y; return [L.id, +h.x.toFixed(3), +h.z.toFixed(3), +(h.y - g).toFixed(3), +(t.y - g).toFixed(3), L.c && L.c.air ? 1 : 0, L.c && L.c.air ? +(L.c.u || 0).toFixed(2) : -1, +t.x.toFixed(3), +t.z.toFixed(3), ...(L.fin && L.fin.p ? (q => [+q.x.toFixed(3), +q.z.toFixed(3)])(X.stage.localToWorld(L.fin.p.clone())) : [0, 0]), ...(L.c && L.c.Wl ? [+L.c.Wl.x.toFixed(3), +L.c.Wl.z.toFixed(3)] : [0, 0]), L.dbg && L.dbg.err != null ? +L.dbg.err.toFixed(3) : -1]; }).concat([[+(__v.model.root.position.x).toFixed(3), +(__v.model.root.position.z).toFixed(3), +(__v.model.root.rotation.y * 57.3).toFixed(1)]]))"), flush=True)      # 11-27 A1：每隻腳掌根／趾尖的世界座標（遊戲公尺）、掌根與趾尖離地高、是否擺盪、擺盪進度；最後一組是 root 位置與朝向
    if os.environ.get('A4P'): print('AP', name, k, page.evaluate("JSON.stringify([+__v.model.lx.stage.getWorldScale(new __v.model.lx.root.position.constructor()).x.toFixed(3), __v.model.lx.ctl.mode, ...(q => [+q.x.toFixed(3), +q.z.toFixed(3)])(__v.model.lx.stage.getWorldPosition(new __v.model.lx.root.position.constructor())), +(__v.model.lx.ctl.crL || 0).toFixed(3)].concat(__v.model.lx.LEGS.map(L => { const c = L.c || {}, d = L.dbg || {}, r = [L.id, c.air ? 1 : 0, +(c.u || 0).toFixed(2), +(c.fyD || 0).toFixed(3), +(c.hmD || 0).toFixed(3), d.hq, d.r, d.dn, d.aE, d.aW, L._lmD || null, L._raD || 0]; L._lmD = null; L._raD = 0; c.hmD = 0; return r; })))"), flush=True)      # 11-27 A4：[id, 擺盪, u, 抬腳曲線高 fyD, swHmin 下限 hmD, 要求掌根高 hq, 伸長比 r, 最短比 dn, 解算肘 aE, 腕 aW, 限速 [[肘要求°,上限°],[腕…]]]（stage 單位）
    if os.environ.get('BOD'): print('BD', name, k, page.evaluate("JSON.stringify((() => { const X = __v.model.lx, TH = X.root.position.constructor, o = X.LEGS.map(L => { const p = L.s.getWorldPosition(new TH()); return [+p.x.toFixed(4), +p.y.toFixed(4), +p.z.toFixed(4)]; }), g = X.stage.getWorldPosition(new TH()), r = X.root.getWorldPosition(new TH()); return [X.LEGS.map(L => L.id), o, [+g.x.toFixed(4), +g.y.toFixed(4), +g.z.toFixed(4)], [+r.x.toFixed(4), +r.y.toFixed(4), +r.z.toFixed(4)], +X.root.position.y.toFixed(4), +X.root.rotation.x.toFixed(4), +X.root.rotation.z.toFixed(4), X.ctl.bdD || null]; })())"), flush=True)      # 12-01 A15：身體探針 [腳名, 每腳肩／髖關節世界座標, stage 世界座標, root 世界座標, root 本地 y, root rot x, root rot z]
    if os.environ.get('SUP'): print('SU', name, k, page.evaluate("JSON.stringify(__v.model.lx.LEGS.map(L => { const c = L.c || {}; return [L.id, c.air ? 1 : 0, c.stp ? 1 : 0, c.key ? 1 : 0, +(c.su || 0).toFixed(2), +(c.lift || 0).toFixed(4), +(c.h || 0).toFixed(4), +(c.y0 || 0).toFixed(4), c.q8s ? 1 : 0, +(c.dur || 0).toFixed(3)]; }))"), flush=True)      # 12-01 A12：站定補步狀態 [id, 擺盪, stp, key, su, lift, h, y0, q8s, dur]
    if os.environ.get('DBGL'): print('DL', name, k, page.evaluate("(() => { const a = window.__dbgLift || []; window.__dbgLift = []; return JSON.stringify([a, __v.model.lx.LEGS.map(L => L.c && L.c.dz), __v.model.lx.ctl.mode]); })()"), flush=True)      # 11-27 A3：這一格之前（上一格到這一格）每次讓腳離地的記錄（網址要加 &dbgL=1）
    if os.environ.get('GPR'): print('GQ', name, k, page.evaluate("(() => { const X = __v.model.lx, r = JSON.stringify([X.ctl.gQ || null, X.LEGS.map(L => L._gpE || []), +(X.ctl.yErr || 0).toFixed(3), X.ctl.tnOn ? 1 : 0, X.LEGS.map(L => { const s = X.T.wp(L.s), h = X.T.wp(L.h), A = X.T.axes(); return [+(L.rr || 0).toFixed(3), +(L.dmL || 0).toFixed(3), +(s.y - h.y).toFixed(3), +h.clone().sub(s).dot(A.fwd).toFixed(3)]; }), +(X.ctl.fLift || 0).toFixed(3), +X.root.position.y.toFixed(3), +(X.ctl.rnW || 0).toFixed(3), X.ctl.cuSt | 0]); for (const L of X.LEGS) L._gpE = []; return r; })()"), flush=True)      # 12-01 A6：步態探針（網址要加 &gpr=1）：[ctl.gQ, 每腳這一格之前的撐地／擺盪切換事件, 外觀朝向差, 原地轉身中, 每腳 [伸長比, 最長 dm, 肩－掌根高差, 掌根在肩前方（模型單位）]]
    if os.environ.get('TGH'): print('TG', name, k, page.evaluate("JSON.stringify(window.__CHf ? __v.model.lx.LEGS.map(L => { const TH = __v.model.lx.root.position.constructor, h = L.h.getWorldPosition(new TH()), t = L.t.getWorldPosition(new TH()); return [L.id, +(t.y - window.__CHf(t.x, t.z)).toFixed(3), +(h.y - window.__CHf(h.x, h.z)).toFixed(3)]; }) : null)"), flush=True)      # 12-01 A8：趾尖、掌根離「真實地形」高度（公尺；要 TGND=1）
    D = D or GD
    if os.environ.get('STAT'): print('STAT', name, k, page.evaluate(STATJS), flush=True)
    if os.environ.get('NOIMG'): return      # 12-01 A6：只要數字的探針錄影不存圖（省時間、省磁碟）
    if os.environ.get('NOFADE'): page.evaluate("() => { __v.model.root.traverse(o => { const ms = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : []; for (const M of ms) { const U = M.userData && M.userData.mfx; if (U && __w.st !== 6) { U.fade.value = 1; M.opacity = 1; } } }); }")      # 錄影用：關掉遊戲『大型野獸擋住鏡頭時變網點』的功能（錄影鏡頭不是遊戲鏡頭）
    for vw in ('side', 'd45'):
        u = page.evaluate("([a,b]) => window.__shot(a,b)", [vw, D]); open(f'{outd}/{name}_{vw}_{k:03d}.jpg', 'wb').write(base64.b64decode(u.split(',', 1)[1]))
RESET = "() => { const v = __v, w = __w, g = __game; w.st = 0; w.t = 0; w.target = null; w.M = null; w.mvc = 0; w.hp = w.hpMax || w.hp; __place(v.z); g.me.x = v.x; g.me.z = v.z - 60; }"
FORCE = """async ([name, dist, wd, sd, rd]) => { const C = await import('/js/core.js'), v = __v, w = __w, g = __game; g.me.x = v.x + Math.sin(v.f) * dist; g.me.z = v.z + Math.cos(v.f) * dist;
  w.target = 'self'; w.provoked = true; w.seen = {}; w.M = C.MOVES[name]; w.arg = 0; w.mvc = (w.M.i + 1); w.st = 2; w.t = 0; w.wd = wd; w.sd = sd; w.rd = rd; w.cd = 9; w.chain = null; return !!w.M; }"""
FORCEC = """async ([name, dist, wd, sd, rd, ch, st]) => { const C = await import('/js/core.js'), v = __v, w = __w, g = __game; g.me.x = v.x + Math.sin(v.f) * dist; g.me.z = v.z + Math.cos(v.f) * dist;
  w.target = 'self'; w.provoked = true; w.seen = {}; w.M = C.MOVES[name]; w.arg = 0; w.chain = ch ? ch.slice() : null; w.mvc = (w.M.i + 1) | (ch && ch.length ? 256 : 0); w.st = st || 2; w.t = 0; w.wd = wd; w.sd = sd; w.rd = rd; w.cd = 9; return !!w.M; }"""
port = random.randint(11900, 12400); srv = serve(port, site)
import hashlib; print('BUILD', hashlib.md5(open(os.path.join(site, 'js', 'lynxrig.js'), 'rb').read()).hexdigest()[:8], flush=True)      # 12-01 A6：run.log 印 build 號（同 seqN）
with sync_playwright() as p:
    b = launch(p); ctx = b.new_context(viewport={'width': 960, 'height': 540}); route_cdn(ctx); ctx.add_init_script(INIT)
    page = ctx.new_page(); page.set_default_timeout(300000); errors = []; watch(page, 'p', errors)
    page.goto(f'http://127.0.0.1:{port}/index.html' + os.environ.get('QS', '')); page.wait_for_function('window.__game || document.getElementById("fatal")', timeout=300000, polling=100)
    page.fill('#nameIn', '測試員'); page.click('#enterBtn'); page.wait_for_function('__game.input.creator === true', polling=100); page.click('#crDone'); page.wait_for_function('__game.input.started === true', polling=100)
    print('setup', page.evaluate(SETUP, [typ, elite]), flush=True)
    if DET: print('CLR', page.evaluate("async () => { const sim = (await import('/js/game.js')).debug.sim, mons = __game.mons; let n = 0; sim.forEach((w, i) => { if (w === __w) return; const x = 3000 + (i % 40) * 30, z = 3000 + Math.floor(i / 40) * 30; for (const o of [w, mons[i]]) { if (!o) continue; o.x = o.hx = o.lx = o.tx = o.ox = x; o.z = o.hz = o.lz = o.tz = o.oz = z; } w.home = null; w.target = null; w.st = 0; w.t = 0; n++; }); return n; }"), flush=True)      # 12-01 A10（照 M4 CLR）：其他野獸全部搬到 3 公里外
    import time as _tm; _t0 = _tm.time()      # 12-01 A10：錄影可重現（rv41：__waitlx 等雲端載模型時遊戲一直跑，段開始的遊戲時間不固定 4.61～6.9 秒）→ 先用真實時間等模型（不步進遊戲），之後步進次數固定
    while not DET and not page.evaluate("() => !!(window.__lynx20 && window.__lynx20.ready()) && window.__q.length > 0") and _tm.time() - _t0 < 300: page.wait_for_timeout(100)      # 12-01 A10 根因：SETUP 換掉 requestAnimationFrame 時，遊戲主迴圈那一幀還掛在瀏覽器真的 rAF 上，要等它真的觸發（真實時間，雲端慢時 1～25 秒）才進 __q；在那之前 adv() 全是空轉（遊戲完全沒跑），所以「遊戲從第幾步開始跑」每次不同
    print('READY', round(_tm.time() - _t0, 2), page.evaluate("() => window.__q.length"), flush=True)
    DRES = '''(sd) => { const v = __v, w = __w, g = __game, sim = g.debug.sim, mons = g.mons;
  sim.forEach((o, i) => { if (o === w) return; const m = mons[i], x = 4000 + (i % 40) * 40, z = 4000 + Math.floor(i / 40) * 40; for (const q of [o, m]) { if (!q) continue; q.x = q.hx = x; q.z = q.hz = z; } o.wx = x; o.wz = z; if (m) { m.tx = m.lx = x; m.tz = m.lz = z; } o.st = 6; o.t = -1e9; o.target = null; o.provoked = false; o.fleeFrom = null; o.M = null; o.mvc = 0; o.chain = null; });
  Object.assign(w, { cd: 0, mcd: {}, seen: {}, provoked: false, fleeFrom: null, kx: 0, kz: 0, immune: 0, chain: null, bo: null, boP: 0, boCd: 0, hits: 0, retreat: 0, sprung: false, enr: 0, calm: 0, rammed: false, wanderT: 0, wx: w.x, wz: w.z });
  v.adt = 0; const m = v.model; if (m && m.lx) { const X = m.lx; if (X.stage && X.stage.parent) X.stage.parent.remove(X.stage); for (const o of X.hide || []) o.visible = true; m.lx = null; }
  if (window.__DRM && m) { if (m.root.parent) m.root.parent.remove(m.root); v.model = null; }      /* DRM＝舊模型也重建：試過（A10_R4）反而兩次錄影整段不同，預設不開 */
  window.__rs = sd; return sim.length; }'''      # 12-01 A10 DRES（每段 settle 時）：其他野獸全部移到 4km 外並設成死亡（不模擬、不用亂數、不擠路線）；岩羊 AI 暫存歸零；新模型 lx 拆掉重建（引擎歷史從這裡開始）；Math.random 重設種子（SEED_<段>，預設 7）。DRES=0 關掉＝舊行為
    if os.environ.get('STCAM'): page.evaluate("window.__stcam = 1")
    page.evaluate("async () => { window.__fx = (await import('/js/actors.js')).fx; window.__nohs = %s; window.__gt = 0; }" % ('true' if os.environ.get('NOHS') else 'false'))      # Q1HS：NOHS=1 關掉遊戲的命中停頓（hitstop＝挨打時整個遊戲 dt 變 0.06 倍，畫面連地面都幾乎不動）；HSP=1 每格印停頓量與遊戲時間
    adv = lambda: page.evaluate('() => { if (window.__rseed) window.__rseed(++window.__fN); if (window.__fx) { if (window.__nohs) window.__fx.hitstop = 0; window.__hs = window.__fx.hitstop; } const r = window.__adv(); window.__gt += window.__hs > 0 ? 0.06 * 8.333 : 8.333; return r; }'); J = page.evaluate
    J(RESET)
    def waitW():      # 12-01 A10（照 M4 waitW，DET）：等模型時只跑極小 dt 畫格（亂數換獨立序列），補到 12 的倍數（世界時間、主亂數都不前進；隔格更新的野獸奇偶不變）
        n = 0; WJ = '() => { const R = Math.random; Math.random = window.__rW; window.__t += 0.001; const c = window.__q.splice(0); window.__noRender = true; c.forEach(cb => cb(window.__t)); Math.random = R; }'
        while n < 30000 and not J('!!(__v.model && __v.model.lx)'): J(WJ); n += 1
        while n % 12: J(WJ); n += 1
        return n
    if DET:
        adv(); print('WAITW init', waitW(), flush=True)
        if 'loco2' in os.environ.get('QS', '') or os.environ.get('L2WAIT') == '1':      # 12-01 L2：loco2.js＋ibex_gait.json 先載完（非同步 import/fetch）才開始推進，DET 重錄同格開始
            print('L2READY', page.evaluate("async () => { const m = await import('/js/loco2.js'); globalThis.__loco2m = m; globalThis.__loco2p = Promise.resolve(); await m.load('assets/meshy/ibex_gait.json'); return m.ready(); }"), flush=True)
        for i in range(239): adv()
    else:
        for i in range(240): adv()
    SYNCJ = '''async (Cs) => { const g = __game, fx = window.__fx, F = new Float64Array(1), I = new BigInt64Array(F.buffer), nx = (x, d) => { F[0] = x; I[0] += BigInt(d); return F[0]; };
  const step = tn => { window.__t = tn; const cbs = window.__q.splice(0); window.__noRender = true; g.me.hp = g.me.hpMax || 9999; if (fx) fx.hitstop = 0; cbs.forEach(cb => cb(tn)); };
  let c = g.getClock(); const need = Cs - c; if (!(need > 0.5)) return ['FAIL', c]; let n = Math.ceil(need / 0.09); n = Math.ceil(n / 4) * 4; const d = need / n;
  for (let i = 0; i < n - 1; i++) step(window.__t + d * 1000);
  c = g.getClock(); let tn = window.__t + (Cs - c) * 1000, k = 0; for (; k < 200; k++) { const r = c + (tn - window.__t) / 1000; if (r === Cs) break; tn = nx(tn, r < Cs ? 1 : -1); }
  step(tn); window.__gt = 0; window.__tD0 = window.__t - 10000; return [n, k, c, g.getClock()]; }'''      # 12-01 A10 SYNC：遊戲時鐘 clock 精準設成 Cs（動作用 clock 當時間，出生前真實時間跑的幀數每次不同）、幀數 animN 對齊 4 的倍數（野獸動作 LOD 降頻相位）、Date.now／__gt 歸零
    if not DET and os.environ.get('DRES', '1') != '0':      # 12-01 A10（DET=0 時的舊做法：SYNC＋DRES，殘差見交接）
        J("() => { const v = __v, w = __w, g = __game; w.st = 0; w.t = 0; w.wanderT = 99; w.target = null; w.wx = w.x; w.wz = w.z; g.me.x = v.x; g.me.z = v.z - 100; }")      # 玩家 100m 外＝岩羊閒置 LOD 4：找牠模型更新的那一格（(animN+id)%4==0）
        ph_ = -1
        for i_ in range(12):
            adv()
            if os.environ.get('SYDBG'): print('SYDBG', i_, J('() => JSON.stringify([__game.getClock(), window.__q.length, __v.adt, __v.st, +Math.hypot(__v.x - __game.me.x, __v.z - __game.me.z).toFixed(1), window.__t])'), flush=True)
            if i_ >= 1 and J('() => __v.model && __v.adt === 0'): ph_ = i_; break
        J("() => { const v = __v, g = __game; g.me.x = v.x; g.me.z = v.z - 200; }")      # 玩家 200m 外：岩羊模型不更新、模擬也略過，SYNC 期間牠完全不動
        print('SYNC', ph_, J(SYNCJ, float(os.environ.get('SYNCC', '120'))), flush=True)
    SEGN = [None]
    def settle(n=90, seg=None):
        __waitlx()      # 11-27 A1：雲端載模型慢，第一段開頭 __v.model 還是 null（被打段的 FIXCAM 讀 root 會出錯）
        J(RESET)
        if not DET and os.environ.get('DRES', '1') != '0': print('DRES', seg, J(DRES, int(os.environ.get('SEED_' + str(seg), '7'))), flush=True); __waitlx()      # 12-01 A10
        J('() => { if (__v.model && __v.model.lx) __v.model.lx.ctl.vyW = null; }')      # 外觀朝向直接對齊遊戲朝向（不然下一段開頭還在慢慢轉回來）
        for i in range(n): adv()
    def pin(seg):      # 11-30 A5：PIN_<段>=x,z,度＝settle 後把遊戲位置／朝向釘成這個值（rv26：錄影朝向要固定成跟通過版一樣，亮度才能比；每次錄影出生後閒晃路線隨引擎亂數不同）；WAIT_<段>=n＝再等到四腳都踩地、離站位 <4% 連續 n 步（最多 900 步，照 seqD KWAIT）才開錄
        for _ in range(int(os.environ.get('XPRE_' + seg, '0'))): adv()      # 12-01 A7：XPRE_<段>=n＝釘位置前多跑 n 步（換不同的起始狀態，驗證步態對起點不敏感）
        sp_ = os.environ.get('PIN_' + seg)
        if sp_:
            x_, z_, d_ = [float(q) for q in sp_.split(',')]
            J("([x, z, f]) => { const w = __w, v = __v; __place(z); for (const o of [w, v]) { o.x = x; o.hx = x; } v.tx = x; v.lx = x; w.f = v.f = f; v.tf = f; w.wx = x; w.wz = z; w.wanderT = 99; w.st = 0; w.t = 0; w.target = null; if (v.model && v.model.lx) v.model.lx.ctl.vyW = null; }", [x_, z_, d_ / 57.2958])
            for _ in range(150): J("(f) => { const w = __w, v = __v; w.st = 0; w.t = 0; w.wanderT = 99; w.wx = w.x; w.wz = w.z; w.f = v.f = f; w.target = null; }", d_ / 57.2958); adv()
        nw_ = int(os.environ.get('WAIT_' + seg, '0'))
        if nw_:
            kc_ = 0; kw_ = 0
            for kw_ in range(900):
                J("() => { const w = __w; w.wanderT = 99; w.st = 0; w.t = 0; w.wx = w.x; w.wz = w.z; w.target = null; }"); adv()
                kc_ = kc_ + 1 if J("() => __v.model.lx.LEGS.every(L => L.c && !L.c.air && (L.c.n || 0) < 0.04)") else 0
                if kc_ >= nw_: break
            print('WAIT', seg, kw_, kc_, flush=True)
    def __waitlx():      # 雲端機器載模型比較慢：等新模型（lx）建好才開始錄（原本第一格就讀 __v.model.lx 會出錯）
        if DET:
            n = waitW()
            if n: print('WAITW', n, flush=True)
            return
        for i_ in range(3000):
            if J('!!(__v.model && __v.model.lx)'): print('WAITLX', i_, flush=True); return
            adv()
    def segT(name): print('SEG', name, 'gt', J('+(window.__gt / 1000).toFixed(3)'), 'clk', J('+__game.getClock().toFixed(3)'), 'fN', J('window.__fN || 0'), 'date', J('Date.now()'), 'fp', J('() => { let a = 0; for (const o of __game.debug.sim) a = (a * 31 + Math.round(o.x * 1000) + Math.round(o.z * 7)) % 1000000007; return a; }'), 'st', J('JSON.stringify([+__w.x.toFixed(3), +__w.z.toFixed(3), +(__w.f * 57.3).toFixed(1)])'), flush=True)      # 12-01 A10：每段開始的遊戲時間（rv41）
    def run(name, steps, every=4, each=None):
        __waitlx()
        segT(name); k = 0
        HSF = [float(x) for x in os.environ['HSF'].split(':')] if os.environ.get('HSF') else None      # 11-27 A1：HSF=步數:秒 在第幾步強制一次命中停頓（重現 i03h，不靠運氣撞到玩家）
        for i in range(steps):
            if each: J(each)
            if HSF and i == int(HSF[0]): J('window.__fx.hitstop = %f' % HSF[1])
            r = adv()
            if i % every == 0:
                if os.environ.get('PRST'): print('ST', name, k, r.get('st'), r.get('stT'), J('JSON.stringify([__v.model.lx && __v.model.lx.ctl.mode, +(__v.model.lx.INR.look||0).toFixed(1), +(__v.model.lx.INR.hk||0).toFixed(2), __v.model.lx.ctl.tA, __v.model.lx.RB.tail.length])'), flush=True)
                if os.environ.get('SPD'): print('SP', name, k, r.get('st'), r.get('sp'), r.get('run'), r.get('sc'), flush=True)
                grab(page, name, k); k += 1
        print(name, 'frames', k, 'last', {a: r.get(a) for a in ('st', 'stT', 'd')}, flush=True)
    J('window.__dy = 0.2')
    SC = os.environ.get('SC', 'c,s,k,h,i,j').split(',')
    def chase(name, nmax):
        J('() => { const v = __v, w = __w, g = __game; g.me.x = v.x + Math.sin(v.f) * 34; g.me.z = v.z + Math.cos(v.f) * 34; w.st = 1; w.t = 0; w.target = "self"; w.provoked = true; w.cd = 9; w.seen = {}; }'); segT(name); k = 0; ok = 0
        for i in range(1500):
            r = adv()
            if r.get('nomodel'): continue
            ok = ok + 1 if (r['st'] == 1 and r.get('sp', 0) > 0.7 * r.get('run', 9)) else 0
            if ok > 30 and i % 4 == 0: grab(page, name, k); k += 1
            if k >= nmax or r.get('d', 99) < 9: break
        print(name, 'frames', k, flush=True)
    RPA = "() => { const r = window.__rpl, i = (window.__ri = (window.__ri ?? -1) + 1) / 4, k = Math.min(r.length - 2, Math.floor(i)), u = Math.min(1, i - k), w = __w, x = r[k][0] + (r[k + 1][0] - r[k][0]) * u, z = r[k][1] + (r[k + 1][1] - r[k][1]) * u; let e = r[k + 1][2] - r[k][2]; e -= Math.round(e / 360) * 360; w.x = w.wx = x; w.z = w.wz = z; w.f = (r[k][2] + e * u) / 57.2958; w.wanderT = 99; }"      # 11-30 A5：RPL_a＝[[x, z, 朝向度], …] 每格（4 步）的遊戲位置，照著重播（通過版 i01 錄影時閒晃路線在第 42 格被別的東西擠開減速、路線跟引擎亂數有關，重錄不出來；重播同一條遊戲路線＝同樣的輸入）
    if 'a' in SC:
        settle(seg='a'); pin('a')
        if os.environ.get('RPL_a'): J('(r) => { window.__rpl = r; window.__ri = -1; }', json.loads(os.environ['RPL_a'])); run('a_walk', int(os.environ.get('AN', '720')), each=RPA)
        else: J('() => { const w = __w; w.wx = w.x; w.wz = w.z + 16; w.wanderT = 99; }'); run('a_walk', int(os.environ.get('AN', '720')), each='() => { __w.wanderT = 99; }')
    if 'r' in SC: settle(seg='r'); chase('r_run', 40)
    def flee(name, nmax):
        J('() => { const v = __v, w = __w, g = __game; g.me.x = v.x - Math.sin(v.f) * 7; g.me.z = v.z - Math.cos(v.f) * 7; w.st = 7; w.t = 0; w.target = null; w.fleeFrom = "self"; w.provoked = true; w.cd = 9; w.seen = {}; }'); segT(name); k = 0; ok = 0
        for i in range(1500):
            r = adv()
            if r.get('nomodel'): continue
            ok = ok + 1 if (r['st'] == 7 and r.get('sp', 0) > 0.6 * r.get('run', 9)) else 0
            if (ok > 20 or k > 0 or os.environ.get('FALL')) and i % 4 == 0: grab(page, name, k); k += 1      # 12-02 L10 FALL=1：從觸發逃跑那一步就開錄（量站定→直接逃跑的起步；舊＝跑到 0.6×跑速 20 步後才錄）
            if k >= nmax: break
        print(name, 'frames', k, 'last', r, flush=True)
    if 'f' in SC: settle(seg='f'); pin('f'); flee('f_flee', int(os.environ.get('FN', '60')))
    if 'm' in SC: settle(seg='m'); pin('m'); print('force ram', J(FORCEC, ['ibex_ram', 8.0, 0.8, float(os.environ.get('RSD', '0.5')), 1.1, None, 2])); run('m_ram', int(os.environ.get('MN', '300')))      # 12-01 A8：RSD＝出招秒數（遊戲 MOVES.ibex_ram.strike）、MN＝步數
    if 'b' in SC:
        settle(seg='b'); pin('b')
        nwb_ = int(os.environ.get('IWK_b', '0'))      # 12-01 A14 IWK_b=n／IWH_b=m：連頂前先朝正前方走 n 步、再站 m 步才出招（真的不同的起始狀態：走路中／剛停下、腳在不同相位起手；照 IWK_i）
        if nwb_: J("() => { const w = __w; w.st = 0; w.t = 0; w.target = null; w.wx = w.x + Math.sin(w.f) * 12; w.wz = w.z + Math.cos(w.f) * 12; w.wanderT = 99; }")
        for _ in range(nwb_): J("() => { __w.wanderT = 99; }"); adv()
        for _ in range(int(os.environ.get('IWH_b', '0'))): J("() => { const w = __w; w.st = 0; w.t = 0; w.wanderT = 99; w.wx = w.x; w.wz = w.z; }"); adv()
        if nwb_: print('IWK', nwb_, J('() => JSON.stringify([+__w.x.toFixed(3), +__w.z.toFixed(3), +(__w.f * 57.3).toFixed(1), +__v.speed.toFixed(2)])'), flush=True)
        segT('b_butt'); print('force butt', J(FORCEC, ['ibex_butt', 2.0, 0.5, 0.25, 0.5, None, 2])); k = 0
        for i in range(300):
            if i == 150: print('force butt2', J(FORCEC, ['ibex_butt', 2.0, 0.4, 0.25, 0.5, None, 2]), J('() => { __w.mvc |= 128; return __w.mvc; }'))      # 第二下＝遊戲的連頂（follow：出招編碼 +128，預備 0.4 秒；畫面那邊 actTimes 也照 0.4 秒算。原本沒加，畫面以為預備 0.5 秒，模擬 0.4 秒就切出招 → 第二下少一格）
            r = adv()
            if i % 4 == 0:
                if os.environ.get('PRST'): print('ST b_butt', k, r.get('st'), r.get('stT'), r.get('d'), J('JSON.stringify([__v.model.lx.ctl.mode, +__v.model.lx.root.position.z.toFixed(3), +(__v.model.lx.INR.pitch||0).toFixed(2), +(__v.model.lx.INR.vf||0).toFixed(2)])'), flush=True)
                grab(page, 'b_butt', k); k += 1
        print('b_butt frames', k, flush=True)
    if 'l' in SC: settle(seg='l'); print('force ledge', J(FORCEC, ['ibex_flee', 9.0, 0.1, 0.1, 3600, None, 4])); run('l_ledge', 240)
    if 'w' in SC: settle(seg='w'); J("() => { window.__t8 = 0; }"); run('w_warn', 150, each="() => { const w = __w, v = __v; window.__t8 += 1 / 120; w.st = 8; w.t = window.__t8; v.st = 8; v.stT = window.__t8; w.target = null; }")
    if 'i' in SC:
        settle(seg='i'); pin('i')
        for _ in range(int(os.environ.get('IHOLD', '150'))): J("() => { const w = __w; w.st = 0; w.t = 0; w.wanderT = 99; w.wx = w.x; w.wz = w.z; }"); adv()      # 11-27 A2：被打前先站定 1.25 秒（原本 settle 後還在閒晃轉向，遊戲朝向剛轉、外觀還在追，被打第 0～9 格看起來原地轉 90°）
        nwk_ = int(os.environ.get('IWK_i', '0'))      # 12-01 A10 IWK_i=n：站定後先朝正前方走 n 步才被打（換真的不同的起始狀態：走路中、腳在不同相位被打；XPRE 只改釘位置前的歷史，站定 2.5 秒後收斂回同一站姿）
        if nwk_: J("() => { const w = __w; w.st = 0; w.t = 0; w.target = null; w.wx = w.x + Math.sin(w.f) * 12; w.wz = w.z + Math.cos(w.f) * 12; w.wanderT = 99; }")
        for _ in range(nwk_): J("() => { __w.wanderT = 99; }"); adv()
        for _ in range(int(os.environ.get('IWH_i', '0'))): J("() => { const w = __w; w.st = 0; w.t = 0; w.wanderT = 99; w.wx = w.x; w.wz = w.z; }"); adv()      # 12-01 A10 IWH_i=n：走完再站 n 步才被打（停下不久、站姿不對稱）
        if nwk_: print('IWK', nwk_, J('() => JSON.stringify([+__w.x.toFixed(3), +__w.z.toFixed(3), +(__w.f * 57.3).toFixed(1), +__v.speed.toFixed(2)])'), flush=True)
        J("() => { window.__t8 = 0; window.__fl = 0; }"); J('window.__fyFix = __v.model.root.rotation.y' if os.environ.get('FIXCAM') else '0'); J("(o) => { const X = __v.model.lx, p = X.stage.getWorldPosition(new X.root.position.constructor()), f = __v.model.root.rotation.y; window.__camW = [p.x - Math.sin(f) * o, __v.model.root.position.y, p.z - Math.cos(f) * o]; }", float(os.environ['CAMW'])) if os.environ.get('CAMW') else 0; run('i_stagger', int(os.environ.get('IN', '150')), each="() => { const w = __w, v = __v; window.__t8 += 1 / 120; if (window.__t8 < 0.9) { w.st = 5; w.t = window.__t8; w.stagDur = 1.0; v.st = 5; v.stT = window.__t8; } else if (!window.__fl) { window.__fl = 1; const g = __game; g.me.x = v.x + Math.sin(v.f) * 4; g.me.z = v.z + Math.cos(v.f) * 4; w.st = 7; w.t = 0; w.target = null; w.fleeFrom = 'self'; w.provoked = true; w.cd = 9; w.seen = {}; } }")      # 被打完一定接逃跑（玩家在正前方 4 公尺：要轉 180° 才跑得掉，遊戲裡最常見的情況）; J('window.__fyFix = null')      # FIXCAM：被打接逃跑時鏡頭固定在世界（原本鏡頭跟著遊戲邏輯朝向一格轉 180°，看起來像身體一下轉過去）
    if 'z' in SC:      # 12-01 A19 SC z：Meshy 參考動畫（assets/meshy/ibex_fawn_ref.json，由 /tmp/a19/tpl.py 從 ibex_anim.glb 取樣 30fps）原樣播在岩羊骨架上、原地循環（只當「目標長相」參考，遊戲不播）；ZCL=片段清單、ZN=每段格數（預設 2 個循環）
        settle(seg='z'); pin('z')
        print('ZREF', J("""async () => { const r = await fetch('/assets/meshy/ibex_fawn_ref.json'); window.__zr = await r.json(); const M = {}; __v.model.root.traverse(o => { if (o.isBone) M[o.name.replace(/[\\[\\]\\.:\\/]/g, '')] = o; }); window.__zb = M; window.__zp = {}; for (const k in M) window.__zp[k] = M[k].position.clone(); return Object.keys(M).length; }"""), flush=True)
        for cl in os.environ.get('ZCL', 'fawn_walk01,fawn_run01,fawn_run02').split(','):
            segT('z_' + cl); n_ = J('(c) => __zr[c].n', cl); nf_ = int(os.environ.get('ZN', '0')) or 2 * n_
            for k in range(nf_):
                for _ in range(4): J("() => { const w = __w; w.st = 0; w.t = 0; w.wanderT = 99; w.wx = w.x; w.wz = w.z; }"); adv()
                print('ZB', cl, k, J("""([c, k]) => { const F = __zr[c].f[k % __zr[c].n], M = __zb; let n = 0; for (const nm in F) { const b = M[nm.replace(/[\\[\\]\\.:\\/]/g, '')]; if (!b) continue; n++; const e = F[nm]; b.quaternion.set(e.q[0], e.q[1], e.q[2], e.q[3]); if (e.dt) b.position.copy(__zp[b.name]).add(new b.position.constructor(e.dt[0], e.dt[1], e.dt[2])); } return n; }""", [cl, k]), flush=True)
                grab(page, 'z_' + cl.replace('fawn_', ''), k)
    if 'j' in SC: settle(seg='j'); pin('j'); J("() => { const w = __w; w.hp = 0; w.st = 6; w.t = 0; }"); run('j_dead', 200)
    if os.environ.get('RB'): print('RB', J('JSON.stringify(__v.model.lx && __v.model.lx.RB)'), flush=True)
    print('lynx', J('JSON.stringify({bad: window.__lynx20 && __lynx20.bad(), mode: __v.model.lx && __v.model.lx.mode})'), 'errs', errors[:5], flush=True)
    b.close()
