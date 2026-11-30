#!/usr/bin/env python3
"""果脊猴遊戲內動作補錄（由 seqI.py 複製）。SC：a 走路 r 追擊奔跑 f 逃跑奔跑 s 伸手偷 t 蹲樹待機 k 猴咬 u 扯披肩 i 被打 j 倒地；GD＝鏡頭距離。
夜鉤猞遊戲內動作補錄：強制指定招式與狀態，逐格錄影。用法同 seq2：seq3.py <site> <outdir> tiger（環境變數 QS='?tiger=20'）"""
import sys, os
src = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'seq2.py')).read().split('\n')
exec('\n'.join(src[:56]))
INIT += '; { const d0 = Date.now(), b = (Math.floor(d0 / 1000 / 4608) * 4608 + 3000) * 1000, RN = Date.now.bind(Date); Date.now = () => b + (window.__t != null ? window.__t - (window.__tD0 ??= window.__t) : 0); }'      # 11-27 Q1：Date.now 跟著遊戲步進時間走（原本跟真實時鐘走，錄 20～30 分鐘會跨進下一段天氣，前後段亮度差到一倍）      # 錄影用：遊戲天氣照現實時鐘排雨（weather08），固定在每段的無雨時段，畫面亮度、野獸察覺距離每次都一樣
SETUP = SETUP.replace("new TH.MeshStandardMaterial({ color: 0x5f8a3c, roughness: 1 })", "new TH.MeshStandardMaterial({ color: 0xffffff, roughness: 1, map: (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'); x.fillStyle = '#5f8a3c'; x.fillRect(0, 0, 64, 64); x.fillStyle = '#527a33'; x.fillRect(0, 0, 32, 32); x.fillRect(32, 32, 32, 32); const t = new TH.CanvasTexture(c); t.wrapS = t.wrapT = TH.RepeatWrapping; t.repeat.set(60, 60); t.colorSpace = TH.SRGBColorSpace; window.__gtex = t; return t; })() })").replace("gm.position.set(px, py + 0.02, pz);", "gm.position.set(px, py + 0.02, pz); if (window.__gtex) window.__gtex.offset.set(px / 2, -pz / 2);")      # 錄影地面：2 公尺一格的棋盤格，格子固定在世界上（鏡頭跟著平移時看得出移動、腳有沒有滑）
SETUP = SETUP.replace('fy = root.rotation.y', 'fy = (window.__fyFix != null ? window.__fyFix : root.rotation.y)')      # FIXCAM：鏡頭方向固定在世界（看得到回身）          # 沿用 seq2 的 INIT／SETUP（確定性步進、棚拍鏡頭）
DET = bool(os.environ.get('DET'))      # 12-01 M4 DET=1：確定性錄影（同 build 連錄兩次逐格相同）。①Date.now 基準固定（原本照真實時鐘每 4608 秒換一格）②頁面載入到 SETUP 之前不跑真實時間畫格（原本載入多久，世界就模擬多久）（wait_for_function 一律 polling=100：預設用 requestAnimationFrame 輪詢，rAF 被接管後會卡死）③等模型載入時只跑「極小 dt＋獨立亂數」的畫格，畫格數補到 12 的倍數（隔格更新的野獸奇偶不變），世界時間與主亂數都不前進
if DET:
    INIT = INIT.replace('b = (Math.floor(d0 / 1000 / 4608) * 4608 + 3000) * 1000', 'b = (1764547200 + 3000) * 1000')
    INIT += '; window.__q = []; window.requestAnimationFrame = cb => { window.__q.push(cb); return 1; }; { let s2 = 424242; window.__rW = () => { s2 |= 0; s2 = s2 + 0x6D2B79F5 | 0; let t = Math.imul(s2 ^ s2 >>> 15, 1 | s2); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; } { let s3 = 7; Math.random = () => { s3 |= 0; s3 = s3 + 0x6D2B79F5 | 0; let t = Math.imul(s3 ^ s3 >>> 15, 1 | s3); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; window.__fN = 0; window.__rseed = n => { s3 = Math.imul(n + 1, 0x9E3779B1) | 0; }; }'      # 每一步開頭把主亂數重設成「第幾步」的種子：某一格多用／少用亂數（非同步載入完成的時機）不會影響之後的格
    SETUP = SETUP.replace('window.__q = [];', 'window.__q = window.__q || [];')
if os.environ.get('PREM'): INIT += '; window.__mqX = true;'      # 11-27 M3 PREM=1：整段錄影果脊猴走跑用 M2 之前的步態（引擎 window.__mqX，遊戲不會設）＝重現通過版 M1 錄影的歷史，用來證明招式本身沒變樣
if os.environ.get('TGND'):      # 11-27 M2 TGND=1（照 seqD D2）：錄影地面改成照真實地形起伏的棋盤格（錄影點有橫坡，平面棋盤上坡側的腳看起來浮空、下坡側插進棋盤）
    INIT += '; window.__TGon = true;'
    SETUP = SETUP.replace("window.__shot = (view, D) =>", """if (window.__TGon) { const CH = (await import('/js/core.js')).height, N = 120, geo = new TH.PlaneGeometry(1, 1, N, N); geo.rotateX(-Math.PI / 2); const pos = geo.attributes.position, uv = geo.attributes.uv, base = []; for (let i = 0; i < pos.count; i++) base.push([pos.getX(i), pos.getZ(i)]);
    const tex = window.__gtex.clone(); tex.repeat.set(1, 1); tex.offset.set(0, 0); tex.needsUpdate = true; const mesh = new TH.Mesh(geo, new TH.MeshStandardMaterial({ color: 0xffffff, roughness: 1, map: tex })); mesh.receiveShadow = true; window.__TGm = mesh; let last = null; const f = t => Math.sign(t) * 60 * (2 * Math.abs(t)) ** 2;
    window.__TG = (px, pz) => { if (!last || Math.hypot(px - last[0], pz - last[1]) > 0.25) { last = [px, pz]; for (let i = 0; i < pos.count; i++) { const x = px + f(base[i][0]), z = pz + f(base[i][1]); pos.setXYZ(i, x, CH(x, z) + 0.003, z); uv.setXY(i, x / 2, -z / 2); } pos.needsUpdate = true; uv.needsUpdate = true; geo.computeVertexNormals(); geo.computeBoundingSphere(); } return mesh; }; }
  window.__shot = (view, D) =>""",1).replace("W.scene.add(gm);", "if (window.__TG) W.scene.add(window.__TG(px, pz)); else W.scene.add(gm);").replace("W.scene.remove(gm);", "W.scene.remove(gm); if (window.__TGm) W.scene.remove(window.__TGm);")
GD = float(os.environ.get('GD', '11'))
GHJS = r"""() => { const X = __v.model.lx, TH = X.root.position.constructor, CH = window.__CH; if (!CH) return 'null'; return JSON.stringify(X.LEGS.map(L => { const h = L.h.getWorldPosition(new TH()), t = L.t.getWorldPosition(new TH()); let sm = 1e9; const v = new TH(); for (const q of (L.sole || [])) { q.m.getVertexPosition(q.i, v); q.m.localToWorld(v); const d = v.y - CH(v.x, v.z); if (d < sm) sm = d; } return [L.id, +(h.y - CH(h.x, h.z)).toFixed(4), +(t.y - CH(t.x, t.z)).toFixed(4), +sm.toFixed(4)]; }).concat([(() => { const s = X.stage.getWorldPosition(new TH()), q = X.stage.getWorldQuaternion(new X.root.quaternion.constructor()), f = new TH(0, 0, 1).applyQuaternion(q), hd = X.root.getObjectByName('head'), hp = hd ? hd.getWorldPosition(new TH()) : s; return [+s.x.toFixed(3), +s.z.toFixed(3), +(Math.atan2(f.x, f.z) * 57.3).toFixed(1), +(hp.y - CH(hp.x, hp.z)).toFixed(3), +hp.x.toFixed(3), +hp.z.toFixed(3)]; })()])); }"""      # 11-27 M2 GH：每隻腳掌根／趾尖離「真實地形」高（公尺），最後一組＝stage 外觀位置 xz、外觀朝向、頭骨離地高、頭骨 xz
MATJS = r"""() => { let o = null; __v.model.lx.stage.traverse(m => { if (!o && m.isMesh && m.material && m.material.userData.mfx) o = m.material; }); if (!o) return 'null'; const U = o.userData.mfx, W = __game.W; let D = null; W.scene.traverse(x => { if (x.isDirectionalLight && (!D || x.intensity > D.intensity)) D = x; }); return JSON.stringify([+o.emissive.r.toFixed(3), +U.rim.value.r.toFixed(3), +U.fade.value.toFixed(3), +U.gain.value.toFixed(3), D ? +D.intensity.toFixed(3) : -1, D ? +(Math.atan2(D.position.x - D.target.position.x, D.position.z - D.target.position.z) * 57.3).toFixed(1) : 0, +W.renderer.toneMappingExposure.toFixed(3), +(__v.model.root.rotation.y * 57.3).toFixed(1), +(__v.flash || 0).toFixed(3)]); }"""      # 11-27 M2 MAT：[閃光 emissive.r, 輪廓光 rim.r, 淡出 fade, gain, 主光強度, 主光方位°, 曝光, 模型朝向°, v.flash]（m08 變暗查因）
STATJS = r'''() => { const m = __v.model, X = m.lx; if (!X) return null; const st = X.stage, TH = st.position.constructor; const v = new TH(), out = { body: 1e9, head: 1e9, leg: 1e9, tail: 1e9, fleg: 1e9 };
  const legB = new Set(), headB = new Set(), tailB = new Set(), fB = new Set(); for (const L of X.LEGS) L.ch[0].traverse(o => { if (o.isBone) { legB.add(o); if (L.kind === 'F') fB.add(o); } }); const hd = X.root.getObjectByName('head'); if (hd) hd.traverse(o => { if (o.isBone) headB.add(o); }); const tl = X.root.getObjectByName('tail_01'); if (tl) tl.traverse(o => { if (o.isBone) tailB.add(o); });
  const gy = st.getWorldPosition(new TH()).y, sc = st.getWorldScale(new TH()).x;
  X.root.traverse(o => { if (!o.isSkinnedMesh) return; const g = o.geometry, SI = g.attributes.skinIndex, SW = g.attributes.skinWeight, bs = o.skeleton.bones;
    for (let i = 0; i < g.attributes.position.count; i += 7) { let k = 0; for (let q = 1; q < 4; q++) if (SW.getComponent(i, q) > SW.getComponent(i, k)) k = q; const b = bs[SI.getComponent(i, k)]; o.getVertexPosition(i, v); o.localToWorld(v); const y = (v.y - gy) / sc; const c = legB.has(b) ? 'leg' : headB.has(b) ? 'head' : tailB.has(b) ? 'tail' : 'body'; if (y < out[c]) out[c] = y; if (c === 'leg' && fB.has(b) && y < out.fleg) out.fleg = y; } });
  for (const k in out) out[k] = +out[k].toFixed(3); return out; }'''
HPJS = r"""() => { const X = __v.model.lx, st = X.stage, TH = st.position.constructor, P = o => { const v = o.getWorldPosition(new TH()); st.worldToLocal(v); return [+v.x.toFixed(3), +v.y.toFixed(3), +v.z.toFixed(3)]; };
  const hd = X.root.getObjectByName('head'), hb = new Set(); if (hd) hd.traverse(o => { if (o.isBone) hb.add(o); }); const L = X.LEGS.find(l => l.id === 'RF'), v = new TH(), mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9];
  X.root.traverse(o => { if (!o.isSkinnedMesh) return; const g = o.geometry, SI = g.attributes.skinIndex, SW = g.attributes.skinWeight, bs = o.skeleton.bones;
    for (let i = 0; i < g.attributes.position.count; i += 3) { let kk = 0; for (let q = 1; q < 4; q++) if (SW.getComponent(i, q) > SW.getComponent(i, kk)) kk = q; if (!hb.has(bs[SI.getComponent(i, kk)])) continue; o.getVertexPosition(i, v); o.localToWorld(v); st.worldToLocal(v); [v.x, v.y, v.z].forEach((c, j) => { mn[j] = Math.min(mn[j], c); mx[j] = Math.max(mx[j], c); }); } });
  return JSON.stringify({ head: hd && P(hd), hbones: [...hb].map(b => [b.name, ...P(b)]), mn: mn.map(c => +c.toFixed(3)), mx: mx.map(c => +c.toFixed(3)), RF: L && [L.s, L.e, L.w, L.h, L.t].map(P), anc: L && [L.anchor.x, L.anchor.z], dMax: L && L.dMax, dMin: L && L.dMin, sc: st.getWorldScale(new TH()).x }); }"""
def grab(page, name, k, D=None):
    if os.environ.get('LD'): print('LD', name, k, page.evaluate("JSON.stringify(__v.model.lx.LEGS.map(L => L.dbg ? [L.id, L.dbg.aE, L.dbg.aW, L.dbg.kA] : [L.id]))"), flush=True)      # 每條腿 [id, 肘/膝變化角 aE, 腕/飛節變化角 aW, 撐地權重 kA]
    if os.environ.get('TX'): print('TX', name, k, page.evaluate("JSON.stringify(__v.model.lx.LEGS.map(L => { const p = __v.model.lx.T.wp(L.h), q = p.clone().sub(__v.model.lx.T.wp(__v.model.lx.root)), A = __v.model.lx.T.axes(); return [L.id, +q.dot(A.right).toFixed(3), +q.dot(A.fwd).toFixed(3), +p.y.toFixed(3), L.c && L.c.air ? +(L.c.u || 0).toFixed(2) : -1]; }))"), flush=True)      # 每隻腳掌根相對身體的左右（右為正）、前後位置（stage 尺度）
    if os.environ.get('QJ'): print('QJ', name, k, page.evaluate("(() => { const X = __v.model.lx, P = window.__pq || (window.__pq = {}); return JSON.stringify(X.LEGS.map(L => { const o = [L.id]; [L.e, L.w].forEach((b, j) => { const key = L.id + j, q = b.quaternion; o.push(P[key] ? +(P[key].angleTo(q) * 57.3).toFixed(1) : 0); P[key] = q.clone(); }); return o; })); })()"), flush=True)      # 實際骨頭（解算＋角速度上限之後）肘／腕（膝／飛節）這一格和上一格的局部旋轉差（度）
    if os.environ.get('LD2'): print('LD2', name, k, page.evaluate("JSON.stringify(__v.model.lx.LEGS.map(L => [L.id, L.dbg && L.dbg.r, L.dbg && L.dbg.phi, L.dbg && L.dbg.fl, L.dbg && L.dbg.up, L.fin && L.fin.p ? +L.fin.p.y.toFixed(3) : null, L.c ? +(L.c.h || 0).toFixed(3) : null]))"), flush=True)      # [id, r 伸長比, phi, fl 額外彎曲, up 著地修正抬高, 解算目標掌根高度 fin.p.y, 步態抬腳高度 c.h]
    if os.environ.get('LD3'): print('LD3', name, k, page.evaluate("JSON.stringify(__v.model.lx.LEGS.map(L => { const d = L.dbg || {}; return [L.id, d.r, d.dn, d.hq, d.up, d.phi, d.aE, d.aW, L.c && L.c.air ? +(L.c.u || 0).toFixed(2) : -1, L.c ? +(L.c.h || 0).toFixed(3) : null, d.pi, d.fl]; }).concat([[+(__v.model.lx.T.wp(__v.model.lx.root).y).toFixed(3)]]))"), flush=True)      # 11-27 M1：[id, 伸長比 r, 最短長度比 dn, 要求掌根高 hq, up, phi, aE, aW, 擺盪 u, 步態抬腳高 c.h, 腳掌 pitch, 額外彎曲]；最後是 root 高度
    if os.environ.get('HP') and k % int(os.environ.get('HP')) == 0: print('HP', name, k, page.evaluate(HPJS), flush=True)      # 11-27 M1：頭骨與右前肢各骨在 stage 座標、頭部網格頂點範圍（搔頭目標用）
    if os.environ.get('LA'): print('LA', name, k, page.evaluate("JSON.stringify(__v.model.lx.LEGS.map(L => { const X = __v.model.lx, TH = X.root.position.constructor, P = [L.s, L.e, L.w, L.h].map(b => b.getWorldPosition(new TH())), an = (a, b, c) => +(b.clone().sub(a).angleTo(c.clone().sub(b)) * 57.2958).toFixed(1); return [L.id, an(P[0], P[1], P[2]), an(P[1], P[2], P[3])]; }))"), flush=True)      # 11-27 M1：畫面上實際關節彎曲角（肘／膝、腕／飛節；世界座標三點，0＝打直）
    if os.environ.get('LIT'): print('LIT', name, k, page.evaluate("(() => { const W = __game.W, o = []; W.scene.traverse(x => { if (x.isLight) o.push(x.type[0] + x.type[1] + ':' + x.intensity.toFixed(2) + (x.color ? '/' + x.color.getHexString() : '')); }); return JSON.stringify({ L: o.slice(0, 8), exp: W.renderer.toneMappingExposure, zone: __game.me.zone, me: [Math.round(__game.me.x), Math.round(__game.me.z)], v: [Math.round(__v.x), Math.round(__v.z)] }); })()"), flush=True)      # 燈光強度／曝光／玩家所在區（查各段亮度不一）
    if os.environ.get('HSP'): print('HS', name, k, page.evaluate('() => [+(window.__hs || 0).toFixed(3), +(window.__gt / 1000).toFixed(3), +(__v.stT || 0).toFixed(3), __v.st, +__v.x.toFixed(3), +__v.z.toFixed(3), +((__v.model.lx && __v.model.lx.ctl.cuL) || 0).toFixed(3), (q => +(Math.atan2(2 * (q.w * q.y + q.x * q.z), 1 - 2 * (q.y * q.y + q.x * q.x)) * 57.3).toFixed(1))(__v.model.lx.stage.getWorldQuaternion(new __v.model.lx.root.quaternion.constructor())), +(__v.model.root.rotation.y * 57.3).toFixed(1)]'), flush=True)
    if os.environ.get('WX'): print('WX', name, k, page.evaluate("JSON.stringify(__v.model.lx.LEGS.map(L => { const X = __v.model.lx, TH = X.root.position.constructor, h = L.h.getWorldPosition(new TH()), t = L.t.getWorldPosition(new TH()), g = X.stage.getWorldPosition(new TH()).y; return [L.id, +h.x.toFixed(3), +h.z.toFixed(3), +(h.y - g).toFixed(3), +(t.y - g).toFixed(3), L.c && L.c.air ? 1 : 0, L.c && L.c.air ? +(L.c.u || 0).toFixed(2) : -1, +t.x.toFixed(3), +t.z.toFixed(3), ...(L.fin && L.fin.p ? (q => [+q.x.toFixed(3), +q.z.toFixed(3)])(X.stage.localToWorld(L.fin.p.clone())) : [0, 0]), ...(L.c && L.c.Wl ? [+L.c.Wl.x.toFixed(3), +L.c.Wl.z.toFixed(3)] : [0, 0]), L.dbg && L.dbg.err != null ? +L.dbg.err.toFixed(3) : -1]; }).concat([[+(__v.model.root.position.x).toFixed(3), +(__v.model.root.position.z).toFixed(3), +(__v.model.root.rotation.y * 57.3).toFixed(1)]]))"), flush=True)      # 11-27 A1：每隻腳掌根／趾尖的世界座標（遊戲公尺）、掌根與趾尖離地高、是否擺盪、擺盪進度；最後一組是 root 位置與朝向
    if os.environ.get('GH'): print('GH', name, k, page.evaluate(GHJS), flush=True)
    if os.environ.get('GP'): print('GP', name, k, page.evaluate("JSON.stringify([__v.model.lx.ctl.gP || null, __v.model.lx.ctl.mode, +(__v.model.lx.ctl.ph || 0).toFixed(3)])"), flush=True)      # 11-27 M2：步態速度／基準速度／步態混合、模式、步態時鐘
    if os.environ.get('MAT'): print('MAT', name, k, page.evaluate(MATJS), flush=True)
    if os.environ.get('GPOS'): print('GPOS', name, k, page.evaluate("(() => { const v = __v, w = __w, g = __game, X = v.model && v.model.lx, TH = X ? X.root.position.constructor : null, sp = X ? X.stage.getWorldPosition(new TH()) : null; return JSON.stringify([w.st, +(w.t || 0).toFixed(3), +v.x.toFixed(4), +v.z.toFixed(4), +(v.f * 57.3).toFixed(1), +(w.f * 57.3).toFixed(1), +g.me.x.toFixed(3), +g.me.z.toFixed(3), sp && +sp.x.toFixed(4), sp && +sp.z.toFixed(4), +(w.vx || 0).toFixed(3), +(w.vz || 0).toFixed(3), w.M && w.M.name, +(window.__hs || 0).toFixed(3), w.kbT != null ? +w.kbT.toFixed(3) : null, w.kx != null ? [+(+w.kx).toFixed(3), +(+w.kz).toFixed(3)] : null]); })()"), flush=True)      # 12-01 M4 GPOS=1：遊戲端 [st, t, v.x, v.z, v.f°, w.f°, 玩家 x, z, stage 世界 x, z, w.vx, w.vz, 招式, hitstop, kbT, kx/kz]（查扯披肩期間誰在推身體）
    D = D or GD
    if os.environ.get('STAT'): print('STAT', name, k, page.evaluate(STATJS), flush=True)
    if os.environ.get('NOFADE'): page.evaluate("() => { __v.model.root.traverse(o => { const ms = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : []; for (const M of ms) { const U = M.userData && M.userData.mfx; if (U && __w.st !== 6) { U.fade.value = 1; M.opacity = 1; } } }); }")      # 錄影用：關掉遊戲『大型野獸擋住鏡頭時變網點』的功能（錄影鏡頭不是遊戲鏡頭）
    for vw in ('side', 'd45'):
        u = page.evaluate("([a,b]) => window.__shot(a,b)", [vw, D]); open(f'{outd}/{name}_{vw}_{k:03d}.jpg', 'wb').write(base64.b64decode(u.split(',', 1)[1]))
RESET = "() => { const v = __v, w = __w, g = __game; w.st = 0; w.t = 0; w.target = null; w.M = null; w.mvc = 0; w.hp = w.hpMax || w.hp; __place(v.z); g.me.x = v.x; g.me.z = v.z - 60; }"
FORCE = """async ([name, dist, wd, sd, rd]) => { const C = await import('/js/core.js'), v = __v, w = __w, g = __game; g.me.x = v.x + Math.sin(v.f) * dist; g.me.z = v.z + Math.cos(v.f) * dist;
  w.target = 'self'; w.provoked = true; w.seen = {}; w.M = C.MOVES[name]; w.arg = 0; w.mvc = (w.M.i + 1); w.st = 2; w.t = 0; w.wd = wd; w.sd = sd; w.rd = rd; w.cd = 9; w.chain = null; return !!w.M; }"""
FORCEC = """async ([name, dist, wd, sd, rd, ch, st]) => { const C = await import('/js/core.js'), v = __v, w = __w, g = __game; g.me.x = v.x + Math.sin(v.f) * dist; g.me.z = v.z + Math.cos(v.f) * dist;
  w.target = 'self'; w.provoked = true; w.seen = {}; w.M = C.MOVES[name]; w.arg = 0; w.chain = ch ? ch.slice() : null; w.mvc = (w.M.i + 1) | (ch && ch.length ? 256 : 0); w.st = st || 2; w.t = 0; w.wd = wd; w.sd = sd; w.rd = rd; w.cd = 9; return !!w.M; }"""
port = random.randint(11900, 12400); srv = serve(port, site)
import hashlib; print('BUILD', hashlib.md5(open(os.path.join(site, 'js', 'lynxrig.js'), 'rb').read()).hexdigest()[:8], flush=True)      # 11-27 M3：run.log 印 build 號（同 seqN）
with sync_playwright() as p:
    b = launch(p); ctx = b.new_context(viewport={'width': 960, 'height': 540}); route_cdn(ctx); ctx.add_init_script(INIT)
    page = ctx.new_page(); page.set_default_timeout(300000); errors = []; watch(page, 'p', errors)
    page.goto(f'http://127.0.0.1:{port}/index.html' + os.environ.get('QS', '')); page.wait_for_function('window.__game || document.getElementById("fatal")', timeout=300000, polling=100)
    page.fill('#nameIn', '測試員'); page.click('#enterBtn'); page.wait_for_function('__game.input.creator === true', polling=100); page.click('#crDone'); page.wait_for_function('__game.input.started === true', polling=100)
    print('setup', page.evaluate(SETUP, [typ, elite]), flush=True)
    if DET: print('CLR', page.evaluate("async () => { const sim = (await import('/js/game.js')).debug.sim, mons = __game.mons; let n = 0; sim.forEach((w, i) => { if (w === __w) return; const x = 3000 + (i % 40) * 30, z = 3000 + Math.floor(i / 40) * 30; for (const o of [w, mons[i]]) { if (!o) continue; o.x = o.hx = o.lx = o.tx = o.ox = x; o.z = o.hz = o.lz = o.tz = o.oz = z; } w.home = null; w.target = null; w.st = 0; w.t = 0; n++; }); return n; }"), flush=True)      # 12-01 M4（DET）：其他野獸全部搬到 3 公里外（同群猴子、別的野獸會跟錄影的猴子互動；它們的模型非同步載入時機不定）
    page.evaluate("async () => { window.__CH = (await import('/js/core.js')).height; }")      # 11-27 M2：GH 探針用真實地形高度
    page.evaluate("async () => { window.__fx = (await import('/js/actors.js')).fx; window.__nohs = %s; window.__gt = 0; }" % ('true' if os.environ.get('NOHS') else 'false'))      # Q1HS：NOHS=1 關掉遊戲的命中停頓（hitstop＝挨打時整個遊戲 dt 變 0.06 倍，畫面連地面都幾乎不動）；HSP=1 每格印停頓量與遊戲時間
    adv = lambda: page.evaluate('() => { if (window.__rseed) window.__rseed(++window.__fN); if (window.__fx) { if (window.__nohs) window.__fx.hitstop = 0; window.__hs = window.__fx.hitstop; } const r = window.__adv(); window.__gt += window.__hs > 0 ? 0.06 * 8.333 : 8.333; return r; }'); J = page.evaluate
    J(RESET)
    def waitW():      # 12-01 M4（DET）：等模型時只跑極小 dt 畫格（亂數換獨立序列），補到 12 的倍數
        n = 0
        while n < 30000 and not J('!!(__v.model && __v.model.lx)'):
            J('() => { const R = Math.random; Math.random = window.__rW; window.__t += 0.001; const c = window.__q.splice(0); window.__noRender = true; c.forEach(cb => cb(window.__t)); Math.random = R; }'); n += 1
        while n % 12: J('() => { const R = Math.random; Math.random = window.__rW; window.__t += 0.001; const c = window.__q.splice(0); window.__noRender = true; c.forEach(cb => cb(window.__t)); Math.random = R; }'); n += 1
        return n
    if DET:
        adv(); print('WAITW init', waitW(), flush=True)
        for i in range(239): adv()
    else:
        for i in range(240): adv()
    def settle(n=90):
        __waitlx()      # 11-27 A1：雲端載模型慢
        J(RESET)
        J('() => { if (__v.model && __v.model.lx) __v.model.lx.ctl.vyW = null; }')      # 外觀朝向直接對齊遊戲朝向（不然下一段開頭還在慢慢轉回來）
        for i in range(n): adv()
    def __waitlx():      # 雲端機器載模型比較慢：等新模型（lx）建好才開始錄（原本第一格就讀 __v.model.lx 會出錯）
        if DET:
            n = waitW()
            if n: print('WAITW', n, flush=True)
            return
        for _ in range(3000):
            if J('!!(__v.model && __v.model.lx)'): return
            adv()
    def run(name, steps, every=4, each=None):
        __waitlx()
        k = 0; J('window.__mvS = 0')
        print('SEG', name, J("JSON.stringify([+(window.__gt || 0).toFixed(1), +((window.__t || 0) - (window.__tD0 || 0)).toFixed(1), +__game.mons.reduce((a, o) => a + (o.x || 0) * 1.37 + (o.z || 0), 0).toFixed(4), +__v.x.toFixed(4), +__v.z.toFixed(4), +(__v.f * 57.3).toFixed(2)])"), flush=True)      # 12-01 M4：段開始的遊戲累積毫秒、Date 時間、全部野獸位置指紋、猴子位置朝向（比對兩次錄影是否同一世界狀態）
        cn0 = J('JSON.stringify([__v.model.lx.ctl.rlN || 0, __v.model.lx.ctl.hxN || 0])')      # 11-27 M1：rlUp／swQ.hx 生效次數（段落前後）
        if os.environ.get('FIXALL'): J('window.__fyFix = __v.model.root.rotation.y')      # FIXALL=1：每段鏡頭朝向都固定在世界（遊戲邏輯朝向一格轉很多時，鏡頭不跟著甩）
        for i in range(steps):
            if each: J(each)
            if os.environ.get('REST'): J("() => { const w = __w, v = __v, g = __game; if (w.st >= 2 && w.st <= 5) window.__mvS = 1; else if (window.__mvS && (w.st === 0 || w.st === 1 || w.st === 7)) { w.st = 0; w.t = 0; w.target = null; w.provoked = false; w.fleeFrom = null; w.cd = 9; g.me.x = v.x; g.me.z = v.z - 60; } }")      # REST=1：招式做完、回到走跑時把玩家移遠，野獸停下來站好（片段錄到動作真的停住）
            r = adv()
            if i % every == 0:
                if os.environ.get('PRST'): print('ST', name, k, r.get('st'), r.get('stT'), J('JSON.stringify([__v.model.lx && __v.model.lx.ctl.mode, +(__v.model.lx.INR.look||0).toFixed(1), +(__v.model.lx.INR.hk||0).toFixed(2), __v.model.lx.ctl.tA, __v.model.lx.RB.tail.length])'), flush=True)
                if os.environ.get('SPD'): print('SP', name, k, r.get('st'), r.get('sp'), r.get('run'), r.get('sc'), flush=True)
                grab(page, name, k)
                cn1 = J('JSON.stringify([__v.model.lx.ctl.rlN || 0, __v.model.lx.ctl.hxN || 0, __v.model.lx.ctl.mode])')
                if cn1 != getattr(run, 'cprev', None) and k > 0: print('CNF', name, k, cn1, flush=True)      # 11-27 M1：這一格 rlUp／hx 計數有變（＝改動在這格生效）
                run.cprev = cn1; k += 1
        print(name, 'frames', k, 'last', {a: r.get(a) for a in ('st', 'stT', 'd')}, flush=True)
        print('CNT', name, cn0, J('JSON.stringify([__v.model.lx.ctl.rlN || 0, __v.model.lx.ctl.hxN || 0])'), flush=True)
        if os.environ.get('FIXALL'): J('window.__fyFix = null')
    J('window.__dy = 0.2')
    SC = os.environ.get('SC', 'c,s,k,h,i,j').split(',')
    def chase(name, nmax):
        J('() => { const v = __v, w = __w, g = __game; g.me.x = v.x + Math.sin(v.f) * 34; g.me.z = v.z + Math.cos(v.f) * 34; w.st = 1; w.t = 0; w.target = "self"; w.provoked = true; w.cd = 9; w.seen = {}; }'); k = 0; ok = 0
        for i in range(1500):
            r = adv()
            if r.get('nomodel'): continue
            ok = ok + 1 if (r['st'] == 1 and r.get('sp', 0) > 0.7 * r.get('run', 9)) else 0
            if ok > 30 and i % 4 == 0:
                grab(page, name, k)
                cn1 = J('JSON.stringify([__v.model.lx.ctl.rlN || 0, __v.model.lx.ctl.hxN || 0, __v.model.lx.ctl.mode])')
                if k == 0: cn0 = J('JSON.stringify([__v.model.lx.ctl.rlN || 0, __v.model.lx.ctl.hxN || 0])')
                if k > 0 and cn1 != getattr(chase, 'cprev', None): print('CNF', name, k, cn1, flush=True)      # 11-27 M2：奔跑段也印 rlUp／hx 計數變動的格
                chase.cprev = cn1; k += 1
            if k >= nmax or r.get('d', 99) < 9: break
        print(name, 'frames', k, flush=True)
        if k: print('CNT', name, cn0, J('JSON.stringify([__v.model.lx.ctl.rlN || 0, __v.model.lx.ctl.hxN || 0])'), flush=True)
    if 'a' in SC: settle(); J('() => { const w = __w, v = __v; ' + ('const W = __game.W; let D = null; W.scene.traverse(x => { if (x.isDirectionalLight && (!D || x.intensity > D.intensity)) D = x; }); const sx = D ? D.position.x - D.target.position.x : 1, sz = D ? D.position.z - D.target.position.z : 0, h = Math.atan2(-sz, sx); w.f = v.f = h; w.wx = w.x + Math.sin(h) * 16; w.wz = w.z + Math.cos(h) * 16;' if os.environ.get('SUNSIDE') else 'w.wx = w.x; w.wz = w.z + 16;') + ' w.wanderT = 99; }'); run('a_walk', int(os.environ.get('AN', '720')), each='() => { __w.wanderT = 99; }')      # SUNSIDE=1：朝『鏡頭那一側（右側）向陽』的方向走（審核比顏色要看向陽面）
    if 'r' in SC:
        settle()
        if os.environ.get('SUNSIDE'): J('() => { const w = __w, v = __v; const W = __game.W; let D = null; W.scene.traverse(x => { if (x.isDirectionalLight && (!D || x.intensity > D.intensity)) D = x; }); const sx = D ? D.position.x - D.target.position.x : 1, sz = D ? D.position.z - D.target.position.z : 0, h = Math.atan2(-sz, sx); w.f = v.f = h; }')
        chase('r_run', 40)
    def flee(name, nmax):
        J('() => { const v = __v, w = __w, g = __game; g.me.x = v.x - Math.sin(v.f) * 7; g.me.z = v.z - Math.cos(v.f) * 7; w.st = 7; w.t = 0; w.target = null; w.fleeFrom = "self"; w.provoked = true; w.cd = 9; w.seen = {}; }'); k = 0; ok = 0
        for i in range(1500):
            r = adv()
            if r.get('nomodel'): continue
            ok = ok + 1 if (r['st'] == 7 and r.get('sp', 0) > 0.6 * r.get('run', 9)) else 0
            if (ok > 20 or k > 0) and i % 4 == 0: grab(page, name, k); k += 1
            if k >= nmax: break
        print(name, 'frames', k, 'last', r, flush=True)
    if 'f' in SC: settle(); flee('f_flee', int(os.environ.get('FN', '60')))
    SUNMV = os.environ.get('SUNMV', '').split(',')      # 11-27 M3 SUNMV=k,u,i：這些招式段先把朝向轉到向陽（同 j 段 SUNF；審核 rv27 比亮度要同朝向）
    def mpre(seg):      # 11-27 M3：招式段的前置（settle＋可選向陽朝向＋PREM）
        settle()
        if seg in SUNMV:
            f = '() => { const w = __w, v = __v; const W = __game.W; let D = null; W.scene.traverse(x => { if (x.isDirectionalLight && (!D || x.intensity > D.intensity)) D = x; }); const sx = D ? D.position.x - D.target.position.x : 1, sz = D ? D.position.z - D.target.position.z : 0, h = Math.atan2(-sz, sx); w.f = v.f = h; w.wanderT = 99; if (v.model && v.model.lx) v.model.lx.ctl.vyW = null; }'
            J(f)
            for i in range(60): adv(); J(f)
    if 's' in SC: mpre('s'); print('force steal', J(FORCEC, ['monkey_steal', 3.6, 0.8, 0.6, 0.6, None, 2])); run('s_steal', 260)
    if 't' in SC: settle(); print('force sit', J(FORCEC, ['monkey_st', 6.0, 0.1, 0.1, 3600, None, 4])); run('t_sit', int(os.environ.get('TN', '1120')))
    if 'k' in SC: mpre('k'); print('force bite', J(FORCEC, ['monkey_bite', 1.6, 0.45, 0.2, 0.6, None, 2])); run('k_bite', 170)
    if 'u' in SC and os.environ.get('XW_u'):      # 12-01 M4 XW_u＝扯披肩前先讓猴子朝玩家走／跑 N 步（玩家在前方 8 公尺），在跨步中途強制出招＝不同起始狀態（腳的相位、身體速度都不同）
        mpre('u'); J('() => { const v = __v, w = __w, g = __game; g.me.x = v.x + Math.sin(v.f) * 8; g.me.z = v.z + Math.cos(v.f) * 8; w.st = 1; w.t = 0; w.target = "self"; w.provoked = true; w.cd = 9; w.seen = {}; }')
        for _ in range(int(os.environ['XW_u'])): adv()
        SUNMV = [x for x in SUNMV if x != 'u']; _mpre0 = mpre; mpre = lambda seg: None if seg == 'u' else _mpre0(seg)
    if 'u' in SC and os.environ.get('XW_u') and os.environ.get('XBRK'):      # 12-01 M5 XBRK=1（搭配 XW_u）：不用 FORCEC 強制進預備，改走遊戲本身的選招（CHASE 選到 monkey_tug → brk 煞停 → WIND）。玩家放在猴子遊戲朝向前方 UD 公尺（預設 2.6）、cd 歸零、咬的冷卻設 99（只會選扯披肩）。u_tug 第 0 格＝開始選招那格，步數 UN（預設 240）
        print('brk tug', J('() => { const v = __v, w = __w, g = __game, D = %s; g.me.x = w.x + Math.sin(w.f) * D; g.me.z = w.z + Math.cos(w.f) * D; w.cd = 0; w.mcd = Object.assign(w.mcd || {}, { monkey_bite: 99 }); w.target = "self"; w.provoked = true; return JSON.stringify([w.st, +(w.f * 57.3).toFixed(1)]); }' % float(os.environ.get('UD', '2.6'))))
        run('u_tug', int(os.environ.get('UN', '240')))
    elif 'u' in SC: mpre('u'); [adv() for _ in range(int(os.environ.get('XPRE_u', '0')))]; print('force tug', J(FORCEC, ['monkey_tug', float(os.environ.get('UD', '1.8')), 0.55, 0.25, 0.7, None, 2])); run('u_tug', 210)
    if 'w' in SC: settle(); J("() => { window.__t8 = 0; }"); run('w_warn', 150, each="() => { const w = __w, v = __v; window.__t8 += 1 / 120; w.st = 8; w.t = window.__t8; v.st = 8; v.stT = window.__t8; w.target = null; }")
    if 'i' in SC: mpre('i'); J("() => { window.__t8 = 0; }"); run('i_stagger', 150, each="() => { const w = __w, v = __v; window.__t8 += 1 / 120; if (window.__t8 < 0.9) { w.st = 5; w.t = window.__t8; w.stagDur = 1.0; v.st = 5; v.stT = window.__t8; } }")
    SUNF = '() => { const w = __w, v = __v; const W = __game.W; let D = null; W.scene.traverse(x => { if (x.isDirectionalLight && (!D || x.intensity > D.intensity)) D = x; }); const sx = D ? D.position.x - D.target.position.x : 1, sz = D ? D.position.z - D.target.position.z : 0, h = Math.atan2(-sz, sx); w.f = v.f = h; w.wanderT = 99; if (v.model && v.model.lx) v.model.lx.ctl.vyW = null; }'      # 朝向：右側（側面鏡頭那側）向陽
    if 'j' in SC:
        settle()
        if os.environ.get('SUNSIDE'):      # 11-27 M2：倒地也固定朝向（m08 接在被打後錄，朝向是被打結束時的朝向，背光那面對著鏡頭＝整段暗 22～31%）
            J(SUNF)
            for i in range(60): adv(); J(SUNF)
        J("() => { const w = __w; w.hp = 0; w.st = 6; w.t = 0; }"); run('j_dead', 200)
    if os.environ.get('RB'): print('RB', J('JSON.stringify(__v.model.lx && __v.model.lx.RB)'), flush=True)
    print('lynx', J('JSON.stringify({bad: window.__lynx20 && __lynx20.bad(), mode: __v.model.lx && __v.model.lx.mode})'), 'errs', errors[:5], flush=True)
    b.close()
