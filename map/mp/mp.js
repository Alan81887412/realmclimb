/* 登界 REALMCLIMB 地圖試玩版：多人連線＋雲端存檔（12-15）
   沿用舊版（萬獸原野）同一套伺服器與資料表，不改伺服器、不開新表：
   - 連線：./room.js（js/sb/room.js 的複本，只多了 rateHz 選項；原檔舊版在用不改）→ config.js 的 relayUrl（Cloudflare Durable Object 中繼，房間 realmclimb-08）。
     舊版遊戲也在同一房間：舊版只畫 presence 有數字 x 的人，所以這裡完全不用 x 這個鍵，改用 g（遊戲代號 'm1'）＋ s（狀態陣列）；
     這裡也只畫 g==='m1' 的人，兩邊互不干擾。
   - 身分／存檔：../../js/sb/client.js 匿名登入（session 存在這個瀏覽器的 localStorage）＋ db.js 的 players/<uid>。
     存在既有存檔 JSON 的 map1 欄位（player_update 淺合併，不會蓋掉舊版遊戲的其他欄位）；還沒有存檔列時才用 player_set 建立。
   - 連不上（沒網路、伺服器擋、Supabase 掛了）：遊戲照常單機玩；本機 localStorage 照舊，重整一樣接續。
   presence 欄位：
     g：'m1'｜n：名字｜k：外觀設定碼（rc_look；room.js 只送有變的欄位，所以名字與外觀只在加入時（快照）與改變時送）
     s：[X, Y, 高度, 朝向(弧度，就是 hero.rotation.y), 動作片段名, 片段時間, 播放倍率, 只播一次(0/1), 重播序號]
   網址參數：?mp=0 關閉｜?mp=1 自動化瀏覽器也開（預設 navigator.webdriver 時不連線，冒煙測試不受影響）｜?relay=wss://… 換中繼（room.js 原有）｜
     ?sbfake=… 假後端（client.js 原有，測試用）｜?nopos 進遊戲不回到上次位置。
   每幀執行的 tick() 不新建物件或陣列（字串、物件只在收到訊息、約每秒 10 次的送出時才建）。 */

const Q = new URLSearchParams(location.search);
const OFF = Q.get('mp') === '0' || (navigator.webdriver && !Q.has('mp'));
const GAME = 'm1', SAVE_KEY = 'map1', T_KEY = 'mp_saveT', POS_KEY = 'mp_pos', GUEST_KEY = 'mp_guest';
const SEND_MS = 100;            /* 自己狀態最多每秒 10 次（只在有變化時送） */
const INTERP_MS = 150;          /* 其他玩家：畫面落後 0.15 秒做內插，網路抖動也平順 */
const SAVE_MS = 30000;          /* 雲端存檔：每 30 秒（有變化才寫）＋離開頁面 */
const NEAR = 60, FAR = 150;     /* 60 m 內每格更新動作、手指、頭髮；60～150 m 每 3 格更新一次；150 m 外不畫 */
const MAX_FULL = 4;             /* 同時最多幾個完整外觀（創角引擎實例，每個約多 150～200 MB 記憶體，筆電偏重：預設 4 人）；超過的人先用簡易身體，有人離開再補建 */
const LOG = (...a) => { try { console.log('[mp]', ...a); } catch (e) {} };
const ls = { get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch (e) {} } };
const withTimeout = (p, ms, what) => new Promise((ok, no) => { const t = setTimeout(() => no(Object.assign(new Error((what || 'op') + ' timeout'), { code: 'timeout' })), ms); Promise.resolve(p).then(v => { clearTimeout(t); ok(v); }, e => { clearTimeout(t); no(e); }); });

/* 本頁一開始的角色 id：要在任務初始化之前記下（任務初始化發現沒有 rc_cid 會自動補一個新的，不能把它當成「玩家重新創角」） */
const CID0 = ls.get('rc_cid') || '';

/* ---------- 名字、外觀 ---------- */
let evName = '', evLook = null;
function myName() {
  const n = (evName || ls.get('rc_name') || '').trim();
  if (n) return n.slice(0, 16);
  let g = ls.get(GUEST_KEY); if (!g) { g = '旅人' + String(Math.floor(1000 + Math.random() * 9000)); ls.set(GUEST_KEY, g); }
  return g;
}
const myLook = () => (evLook != null ? evLook : ls.get('rc_look') || '');
addEventListener('rc:player', e => { const d = e && e.detail || {}; if (typeof d.name === 'string') evName = d.name; if (d.look != null) evLook = typeof d.look === 'string' ? d.look : (() => { try { return btoa(unescape(encodeURIComponent(JSON.stringify(d.look)))); } catch (x) { return ''; } })(); idSync(); saveSoon(); });

/* ---------- 畫面右上：連線狀態 ---------- */
const hud = document.createElement('div'); hud.id = 'mpHud';
const css = document.createElement('style');
css.textContent = '#mpHud{position:fixed;top:10px;right:270px;z-index:11;pointer-events:none;font:600 12px system-ui,sans-serif;color:#e6eef5;background:rgba(15,27,38,.72);border-radius:10px;padding:3px 9px;white-space:nowrap}#mpHud i{display:inline-block;width:7px;height:7px;border-radius:50%;margin-right:5px;background:#888;vertical-align:1px}#mpHud.on i{background:#5fd07a}#mpHud.wait i{background:#e0b040}body:not(.dev) #mpHud{right:14px}@media(max-width:700px){#mpHud{top:auto;right:auto;left:50%;transform:translateX(-50%);bottom:6px;font-size:11px}}';
function hudSet(cls, txt) { if (hud.className !== cls) hud.className = cls; if (hud.textContent !== txt) { hud.innerHTML = '<i></i>'; hud.appendChild(document.createTextNode(txt)); } }
function mountHud() { if (!hud.parentNode && document.body) { document.head.appendChild(css); document.body.appendChild(hud); } }
if (OFF) { /* 關閉時不顯示 */ } else { mountHud(); hudSet('wait', '連線中…'); }

/* ---------- 等地圖建好（index.html 在初始化最後放 window.__mpHost） ---------- */
let H = null;
const hostP = new Promise(ok => { const t = () => { if (window.__mpHost) { H = window.__mpHost; ok(H); } else setTimeout(t, 200); }; t(); });

/* ============================== 雲端存檔 ============================== */
const SV = { uid: null, db: null, doc: null, ready: false, saving: false, lastJson: '', tok: '', base: '', key: '', err: '', okAt: 0, kaT: 0 };   /* kaT：最後一次離頁 keepalive 送出的快照時間 */
/* 本機「已同步到雲端的時間」只往前不倒退（較慢的舊請求晚完成也不會把它改回去） */
const markT = t => { if (t > (+ls.get(T_KEY) || 0)) ls.set(T_KEY, String(t)); };
function collectLS() {
  const o = {}; let total = 0; const cid = ls.get('rc_cid') || '';
  try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (!k || k.slice(0, 3) !== 'rc_') continue;
    const qm = /^rc_quest_act\d+_(.+)$/.exec(k); if (qm && cid && qm[1] !== cid) continue;   /* 舊角色（重新創角前）的任務進度不存 */ const v = localStorage.getItem(k); if (v == null || v.length > 16000) continue; if (total + v.length + k.length > 40000) continue; o[k] = v; total += v.length + k.length; } } catch (e) {}
  return o;
}
function curPos() {
  if (H && H.P && Number.isFinite(H.P.X)) { const P = H.P; return { X: Math.round(P.X * 100) / 100, Y: Math.round(P.Y * 100) / 100, y: Math.round(P.y * 100) / 100, f: Math.round(P.head * 1000) / 1000 }; }
  try { const p = JSON.parse(ls.get(POS_KEY) || 'null'); if (p && Number.isFinite(p.X)) return p; } catch (e) {}
  return null;
}
function keepPosLocal() { const p = curPos(); if (p && H) ls.set(POS_KEY, JSON.stringify(p)); }
function snapshot() { return { v: 1, t: Date.now(), cid: ls.get('rc_cid') || '', ls: collectLS(), pos: curPos() }; }   /* cid：角色 id（重新創角會換新的） */
/* 比對用：時間不算 */
const sameSnap = s => JSON.stringify([s.ls, s.pos]);

async function cloudInit() {
  const C = await withTimeout(import('../../js/sb/client.js'), 10000, 'load client');
  if (!C.configured()) throw new Error('not_configured');
  const D = await withTimeout(import('../../js/sb/db.js'), 10000, 'load db');
  const me = await withTimeout(C.ensureSession(), 12000, 'session');
  SV.uid = me.id; SV.db = D.createDb(); SV.doc = SV.db.doc('players/' + SV.uid);
  try { const { SB } = await import('../../js/sb/config.js'); SV.base = String(SB.url || '').replace(/\/+$/, ''); SV.key = C.sbKey(); } catch (e) {}
  try { const c = await C.getClient(); if (c.restBase) SV.base = c.restBase; /* 假後端 */ SV.client = c; await refreshTok(); c.auth.onAuthStateChange((ev, s) => { if (s && s.access_token) SV.tok = s.access_token; }); } catch (e) {}
  const g = await SV.doc.get(); const d = g && g.exists ? g.data() : null; const m = d && d[SAVE_KEY];
  const localT = +ls.get(T_KEY) || 0;
  /* 讀回條件：雲端比本機新，而且是同一個角色（本機沒有角色 id＝本機資料不見了，也讀回）；本機已經重新創角（角色 id 不同）就不蓋掉 */
  const localCid = CID0;
  if (m && m.v === 1 && +m.t > localT && m.ls && typeof m.ls === 'object' && (!localCid || !m.cid || m.cid === localCid)) restore(m);
  SV.ready = true; SV.lastJson = m ? sameSnap(m) : '';
  /* 還沒有存檔列：現在就建立（離開頁面的 keepalive 只能用 player_update，沒有列會失敗） */
  if (!g || !g.exists) { SV.needRow = true; await save('force'); }
  LOG('雲端存檔就緒', m ? '（雲端 ' + new Date(m.t).toLocaleString() + '）' : '（雲端還沒有存檔）');
}
async function refreshTok() { try { const g = await SV.client.auth.getSession(); const s = g && g.data && g.data.session; if (s && s.access_token) SV.tok = s.access_token; } catch (e) {} }
function restore(m) {
  let changed = false;
  for (const k in m.ls) { if (k.slice(0, 3) !== 'rc_' || typeof m.ls[k] !== 'string') continue; if (ls.get(k) !== m.ls[k]) { ls.set(k, m.ls[k]); changed = true; } }
  if (m.pos && Number.isFinite(m.pos.X)) {
    ls.set(POS_KEY, JSON.stringify(m.pos));
    /* 地圖已經就緒、已經套用過本機位置：直接移過去（不然之後每 5 秒的本機位置會蓋掉讀回的位置） */
    if (H && posDone && !Q.has('nopos')) try { placeAt(m.pos); } catch (e) {}
  }
  ls.set(T_KEY, String(m.t));
  LOG('雲端存檔比本機新，已讀回', Object.keys(m.ls).length, '個欄位');
  /* 遊戲一載入就會讀本機資料（成長 rc_grow 在標題畫面就讀了）：重新載入一次讓遊戲用讀回的資料（同一份雲端存檔只重載一次，不會循環）。
     只有雲端比本機新時才會發生（同一瀏覽器正常遊玩不會），例如本機資料被清掉但登入還在 */
  if (changed) { let done = null; try { done = sessionStorage.getItem('mp_reload'); } catch (e) {} if (done !== String(m.t)) { try { sessionStorage.setItem('mp_reload', String(m.t)); } catch (e) {} location.reload(); } }
}
async function save(why) {
  if (!SV.ready || SV.saving) return false;
  keepPosLocal();
  const snap = snapshot(), j = sameSnap(snap);
  if (j === SV.lastJson && why !== 'force') return true;
  SV.saving = true;
  try {
    if (SV.needRow) { await SV.doc.set({ [SAVE_KEY]: snap }); SV.needRow = false; }
    else try { await SV.doc.update({ [SAVE_KEY]: snap }); }
    catch (e) { if (e && e.code === 'not_found') await SV.doc.set({ [SAVE_KEY]: snap }); else throw e; }
    SV.okAt = Date.now(); SV.err = '';
    if (SV.kaT > snap.t) { SV.again = true; }   /* 這次寫入途中又送過較新的離頁快照：這份舊的可能晚到蓋掉它，結束後馬上再存一次最新的 */
    else { SV.lastJson = j; markT(snap.t); }
    refreshTok();
    return true;
  } catch (e) { SV.err = (e && (e.code || e.message)) || 'error'; LOG('雲端存檔失敗', SV.err); return false; }
  finally { SV.saving = false; if (SV.again) { SV.again = false; setTimeout(() => save('force'), 0); } }
}
let saveT = 0; function saveSoon() { if (!SV.ready) return; clearTimeout(saveT); saveT = setTimeout(() => save('soon'), 1500); }
/* 離開頁面：頁面關閉時一般的請求會被中斷，改用 keepalive 直接呼叫同一支 RPC（player_update，同一個登入身分） */
function saveOnLeave() {
  keepPosLocal();
  if (!SV.ready || !SV.tok || !SV.base) return;
  const snap = snapshot(), j = sameSnap(snap); if (j === SV.lastJson) return;
  const body = JSON.stringify({ p_patch: { [SAVE_KEY]: snap } }); if (body.length > 60000) return;
  if (SV.needRow) return;   /* 存檔列還沒建好（第一次存檔失敗）：交給定時存檔 */
  /* 成功才標記已同步；失敗（斷網、token 過期）就保留，下次定時存檔或離頁再送 */
  try { fetch(SV.base + '/rest/v1/rpc/player_update', { method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json', apikey: SV.key || '', Authorization: 'Bearer ' + SV.tok }, body }).then(r => { if (r.ok) { SV.lastJson = j; markT(snap.t); } }, () => {}); SV.kaT = snap.t; if (SV.saving) SV.again = true; } catch (e) {}
}
addEventListener('pagehide', saveOnLeave);
document.addEventListener('visibilitychange', () => { if (document.hidden) saveOnLeave(); });

/* 移到存檔位置：teleport 會選最高的可站表面（橋面、屋頂）並在被擋住時往外找空地；
   存檔有高度時，改用「存檔高度」選所在樓層（橋下、屋簷下），而且那裡沒被擋住才用 */
function placeAt(p) {
  H.teleport(p.X, p.Y);
  const P = H.P;
  if (Number.isFinite(p.y) && Math.abs(P.X - p.X) < 1e-3 && Math.abs(P.Y - p.Y) < 1e-3) {
    const y = H.walkTop(p.X, p.Y, p.y + .3);
    if (Math.abs(y - p.y) < 1 && !(H.blocked && H.blocked(p.X, p.Y, y))) { P.y = y; P.vy = 0; P.onG = true; }
  }
  if (Number.isFinite(p.f)) P.head = p.f;
}
/* 進遊戲回到上次位置（本機或雲端讀回的）；位置被擋住時 teleport 自己會往外找空地 */
let posDone = false;
function applyPos() {
  if (posDone || !H) return; posDone = true;
  if (Q.has('nopos')) return;
  let p = null; try { p = JSON.parse(ls.get(POS_KEY) || 'null'); } catch (e) {}
  if (!p || !Number.isFinite(p.X) || !Number.isFinite(p.Y)) return;
  try { placeAt(p); LOG('回到上次位置', p.X, p.Y); } catch (e) {}
}

/* ============================== 連線 ============================== */
let room = null, connected = false;
const remotes = new Map();      /* peer → 遠端玩家 */
const RL = [];                  /* 同一批遠端玩家的陣列：每格用索引走訪，不建迭代器 */
let nOnline = 0;
function deviceId() { let v = ls.get('dengjie-device'); if (!v) { v = 'd' + Math.random().toString(36).slice(2, 12); ls.set('dengjie-device', v); } return v; }
async function netInit() {
  const R = await withTimeout(import('./room.js'), 10000, 'load room');   /* js/sb/room.js 的複本（加了 rateHz），連線、傳輸層、設定照用 js/sb/ */
  room = R.createRoom({
    getUid: async () => { try { const C = await import('../../js/sb/client.js'); if (!C.configured()) return deviceId(); return (await withTimeout(C.ensureSession(), 8000, 'uid')).id; } catch (e) { return deviceId(); } },
    rateHz: N => Math.max(3, Math.min(10, 100 / N)),   /* 10 人以內每秒 10 次；更多人自動降（伺服器每連線上限 30 則／秒） */
  });
  window.__mpRoom = room;
  room.onConnection(c => { connected = !!c; hudUpd(); if (c) idSync(true); });
  room.onPeers(onPeers);
  idSync(true);
}
let idT = 0;
function idSync(force) { if (!room) return; const n = myName(), k = myLook(); room.presence({ g: GAME, n, k }); }
setInterval(() => { if (room) idSync(); }, 1500);   /* 名字、外觀改了（創角、貼設定碼）才會真的送出；沒變 room.js 會略過 */
function hudUpd() {
  if (OFF) return;
  if (!room) { hudSet('', '單機（未連線）'); return; }
  if (!connected) { hudSet('wait', '連線中…'); return; }
  hudSet('on', '線上 ' + (nOnline + 1) + ' 人');
}

/* ---------- 送出自己的狀態 ---------- */
const SVEC = [0, 0, 0, 0, '', 0, 1, 0, 0], SPATCH = { s: SVEC };
const last = { X: 1e9, Y: 1e9, h: 1e9, f: 1e9, n: '', ts: 1, t: 0, once: 0, rs: 0, acc: 0, at: null, at0: 0 };
const r2 = v => Math.round(v * 100) / 100;
function sendTick(dt) {
  if (!room || !connected || !H) return;
  last.acc += dt * 1000; if (last.acc < SEND_MS) return; last.acc = 0;
  const P = H.P, hero = H.hero, CB = H.CB; if (!P || !hero) return;
  let n = H.heroCur, a;
  if (n === '__split') { n = H.splitN || 'Idle'; a = H.splitA; } else a = H.heroActs[n];   /* 上下半身分開播（蓄力、邊跑邊擋）：送上半身的片段 */ const t = a ? a.time : 0, ts = a ? (a.paused || !a.enabled ? 0 : a.timeScale) : 1, once = a && a.loop === H.THREE.LoopOnce ? 1 : 0;
  /* 只播一次的片段：同一片段又從頭播（連段）→ 重播序號 +1 */
  if (a && a === last.at && once && t + 0.05 < last.at0) last.rs = (last.rs + 1) % 1000;
  last.at = a; last.at0 = t;
  const X = P.X, Y = P.Y, h = P.y + ((CB && CB.hop) || 0), f = hero.rotation.y;
  let df = Math.abs(f - last.f) % (2 * Math.PI); if (df > Math.PI) df = 2 * Math.PI - df;
  const ch = Math.abs(X - last.X) > 0.03 || Math.abs(Y - last.Y) > 0.03 || Math.abs(h - last.h) > 0.03 || df > 0.03 || n !== last.n || Math.abs(ts - last.ts) > 0.05 || last.rs !== SVEC[8] || (ts === 0 && Math.abs(t - last.t) > 0.03);
  if (!ch) return;
  last.X = X; last.Y = Y; last.h = h; last.f = f; last.n = n; last.ts = ts; last.t = t;
  SVEC[0] = r2(X); SVEC[1] = r2(Y); SVEC[2] = r2(h); SVEC[3] = Math.round(f * 1000) / 1000; SVEC[4] = n || ''; SVEC[5] = r2(t); SVEC[6] = r2(ts); SVEC[7] = once; SVEC[8] = last.rs;
  room.presence(SPATCH);
}

/* ============================== 其他玩家 ============================== */
const NS = 8;   /* 每人保留最近 8 筆位置（環狀） */
const AQ = 8;   /* 每人最多排 8 個待套用的動作變化 */
function onPeers(list) {
  if (!H) return;
  const seen = new Set(); let n = 0;
  for (const p of list) {
    if (p.isMe && p.sameTab) continue;
    const pr = p.presence || {}; if (pr.g !== GAME || !Array.isArray(pr.s) || pr.s.length < 9) continue;
    n++; seen.add(p.peer);
    let r = remotes.get(p.peer); if (!r) { r = addRemote(p.peer); remotes.set(p.peer, r); RL.push(r); }
    r.seenAt = performance.now();
    if (pr.n !== r.name) { r.name = String(pr.n || '旅人').slice(0, 16); if (r.lab) r.lab.d.textContent = r.name; }
    if ((pr.k || '') !== r.look) { r.look = pr.k || ''; r.err = ''; queueBuild(r); }
    if (pr.s !== r.lastS) { r.lastS = pr.s; ingest(r, pr.s); }
  }
  let gone = false; for (const [id, r] of remotes) if (!seen.has(id)) { removeRemote(r); remotes.delete(id); const i = RL.indexOf(r); if (i >= 0) RL.splice(i, 1); gone = true; }
  if (gone) for (const r of remotes.values()) if (!r.cc && !r.err) queueBuild(r);   /* 有人離開、完整外觀名額空出來：補建 */
  nOnline = n; hudUpd();
}
function addRemote(peer) {
  const THREE = H.THREE;
  const r = { peer, name: '', look: null, lastS: null, seenAt: 0, g: new THREE.Group(), body: null, cc: null, root: null, mix: null, acts: null, cur: null, grip: null, sword: null, building: false, gen: 0,
    tx: new Float64Array(NS), ty: new Float64Array(NS), th: new Float64Array(NS), tf: new Float64Array(NS), tt: new Float64Array(NS), ns: 0, hd: 0,
    x: 0, y: 0, h: 0, f: 0, anim: { n: 'Idle', t: 0, ts: 1, once: 0, rs: -1 },
    aq: { n: new Array(AQ).fill(''), t: new Float64Array(AQ), ts: new Float64Array(AQ), once: new Uint8Array(AQ), rs: new Int32Array(AQ), at: new Float64Array(AQ), h: 0, cnt: 0, ln: '', lrs: -1, lts: 1, lt: 0 }, skip: 0, acc: 0, srgbT: 0, lab: null, vis: true };
  r.body = simpleBody(); r.g.add(r.body); H.scene.add(r.g);
  H.addLabel(0, 0, '旅人', 'pl', '#7fd4ff', 80, { abs: 0 }); r.lab = H.LB[H.LB.length - 1]; r.lab.d.classList.add('mpName');
  return r;
}
function removeRemote(r) {
  r.gen++;
  if (r.lab) { const i = H.LB.indexOf(r.lab); if (i >= 0) H.LB.splice(i, 1); r.lab.d.remove(); r.lab = null; }
  H.scene.remove(r.g); disposeCC(r);
}
/* 簡易身體（外觀還在建、或同時人數超過上限時）：跟主角載不到模型時的測試身體一樣，所有人共用幾何與材質 */
let SB_GEO = null;
function simpleBody() {
  const THREE = H.THREE;
  if (!SB_GEO) SB_GEO = { b: new THREE.CylinderGeometry(.3, .34, 1.0, 12), h: new THREE.SphereGeometry(.3, 14, 10), mb: new THREE.MeshLambertMaterial({ color: 0x5f86b8 }), mh: new THREE.MeshLambertMaterial({ color: 0xf3d2b0 }) };
  const g = new THREE.Group(); const b = new THREE.Mesh(SB_GEO.b, SB_GEO.mb); b.position.y = .75; b.castShadow = true; g.add(b); const hd = new THREE.Mesh(SB_GEO.h, SB_GEO.mh); hd.position.y = 1.45; hd.castShadow = true; g.add(hd);
  return g;
}
function ingest(r, s) {
  const X = +s[0], Y = +s[1], h = +s[2], f = +s[3]; if (!Number.isFinite(X) || !Number.isFinite(Y) || !Number.isFinite(h) || !Number.isFinite(f)) return;
  const now = performance.now();
  if (r.ns === 0) { r.x = X; r.y = Y; r.h = h; r.f = f; }
  else {
    const li = (r.hd + NS - 1) % NS;
    /* 停了一陣子又開始動：補一筆「剛剛還在原地」，才不會從很久以前的位置滑過來 */
    if (now - r.tt[li] > 250) push(r, r.tx[li], r.ty[li], r.th[li], r.tf[li], now - SEND_MS);
    /* 跳太遠（傳送、重生）：直接到位 */
    if (Math.abs(X - r.tx[li]) + Math.abs(Y - r.ty[li]) > 15) { r.ns = 0; r.x = X; r.y = Y; r.h = h; r.f = f; }
  }
  push(r, X, Y, h, f, now);
  /* 動作也跟位置一樣延後 0.15 秒才換（放進小佇列，tick 到時間才套用），起手、落地才會跟位置對得上 */
  const q = r.aq, n = String(s[4] || 'Idle'), rs = s[8] | 0, ts0 = +s[6], t0 = +s[5], ts = Number.isFinite(ts0) ? ts0 : 1, t = Number.isFinite(t0) ? t0 : 0;
  if (!(n !== q.ln || rs !== q.lrs || ts !== q.lts || (ts === 0 && t !== q.lt))) return;
  q.ln = n; q.lrs = rs; q.lts = ts; q.lt = t;
  if (q.cnt === AQ) { q.h = (q.h + 1) % AQ; q.cnt--; }   /* 滿了丟最舊的 */
  const i = (q.h + q.cnt) % AQ; q.n[i] = n; q.t[i] = t; q.ts[i] = ts; q.once[i] = s[7] ? 1 : 0; q.rs[i] = rs; q.at[i] = now; q.cnt++;
}
/* 每格：把畫面時間已到的動作變化套用上去 */
function animTick(r, now) {
  const q = r.aq, rt = now - INTERP_MS;
  while (q.cnt && q.at[q.h] <= rt) {
    const i = q.h, a = r.anim, restart = q.rs[i] !== a.rs;
    a.n = q.n[i]; a.t = q.t[i]; a.ts = q.ts[i]; a.once = q.once[i]; a.rs = q.rs[i];
    q.h = (q.h + 1) % AQ; q.cnt--;
    playAnim(r, restart);
  }
}
function push(r, X, Y, h, f, t) { const i = r.hd; r.tx[i] = X; r.ty[i] = Y; r.th[i] = h; r.tf[i] = f; r.tt[i] = t; r.hd = (i + 1) % NS; if (r.ns < NS) r.ns++; }
const angLerp = (a, b, k) => { let d = (b - a) % (2 * Math.PI); if (d > Math.PI) d -= 2 * Math.PI; else if (d < -Math.PI) d += 2 * Math.PI; return a + d * k; };
/* 內插：找出畫面時間（現在 −0.15 秒）前後兩筆 */
function interp(r, now) {
  if (!r.ns) return;
  const rt = now - INTERP_MS; let newer = -1;
  for (let k = 1; k <= r.ns; k++) {
    const i = (r.hd - k + NS) % NS;
    if (r.tt[i] <= rt) {
      if (newer < 0) { r.x = r.tx[i]; r.y = r.ty[i]; r.h = r.th[i]; r.f = r.tf[i]; return; }   /* 最新一筆也比畫面時間舊：停在最新位置 */
      const u = (rt - r.tt[i]) / Math.max(1, r.tt[newer] - r.tt[i]);
      r.x = r.tx[i] + (r.tx[newer] - r.tx[i]) * u; r.y = r.ty[i] + (r.ty[newer] - r.ty[i]) * u; r.h = r.th[i] + (r.th[newer] - r.th[i]) * u; r.f = angLerp(r.tf[i], r.tf[newer], u); return;
    }
    newer = i;
  }
  const o = (r.hd - r.ns + NS) % NS; r.x = r.tx[o]; r.y = r.ty[o]; r.h = r.th[o]; r.f = r.tf[o];   /* 全部都比畫面時間新（剛加入）：用最舊那筆 */
}
function playAnim(r, restart) {
  if (!r.acts) return;
  const THREE = H.THREE, A = r.anim;
  const act = r.acts[A.n] || r.acts.Idle; if (!act) return;
  const dur = act.getClip().duration;
  if (r.cur !== act || restart) {
    if (r.cur && r.cur !== act) r.cur.fadeOut(.15);
    act.reset(); act.setLoop(A.once ? THREE.LoopOnce : THREE.LoopRepeat); act.clampWhenFinished = !!A.once;
    act.fadeIn(r.cur && r.cur !== act ? .15 : 0).play(); r.cur = act;
    act.time = A.once ? Math.max(0, Math.min(A.t, dur - 1e-3)) : (dur > 0 ? A.t % dur : 0);   /* 已經延後到跟位置同一個畫面時間，直接用對方的片段時間 */
  }
  act.timeScale = A.ts;
  if (A.ts === 0) act.time = Math.max(0, Math.min(A.t, dur - 1e-3));
}

/* ---------- 完整外觀：每人一個創角引擎實例（cc/cc.js 的 CCEMBED，跟主角 ccLoad 同做法） ---------- */
let FACE = null; const JC = {}, DET = {};
const queue = []; let building = false;
function queueBuild(r) { if (!queue.includes(r)) queue.push(r); pump(); }
async function pump() {
  if (building || !queue.length || !H) return;
  const r = queue.shift(); if (!remotes.has(r.peer) || (r.cc && r.ccLook === r.look)) { pump(); return; }   /* 已離開、或已經是這個外觀 */
  let full = 0; for (const o of remotes.values()) if (o.cc) full++;
  if (!r.cc && full >= MAX_FULL) { pump(); return; }   /* 超過上限：留簡易身體 */
  building = true; const gen = ++r.gen, look = r.look;
  try { await buildCC(r, look, gen); }
  catch (e) { r.err = (e && e.message) || 'error'; LOG('其他玩家外觀建立失敗，用簡易身體', r.err); }
  finally { building = false; setTimeout(pump, 50); }
}
function parseLook(code) { if (!code) return null; try { return JSON.parse(decodeURIComponent(escape(atob(String(code).trim())))); } catch (e) { return null; } }
async function buildCC(r, code, gen) {
  if (!window.CCEMBED) return;
  const THREE = H.THREE;
  if (!FACE) FACE = fetch('cc/face.json').then(x => { if (!x.ok) throw new Error('face'); return x.json(); });
  let face; try { face = await withTimeout(FACE, 30000, 'face'); } catch (e) { FACE = null; throw e; }
  const EL = {};
  const X = { R3: H.renderer, face, det: DET, look: parseLook(code),
    json(f) { return JC[f] || (JC[f] = withTimeout(fetch(f).then(x => { if (!x.ok) throw new Error(f); return x.json(); }), 30000, f).then(j => { const m = /h\/h(\d+)\.json$/.exec(f); if (m && j.extras && j.extras.det) DET[m[1]] = j.extras.det; return j; }, e => { delete JC[f]; throw e; })); },
    el: id => EL[id] || (EL[id] = document.createElement(id === 'c' ? 'canvas' : 'div')) };
  /* 創角程式開頭會讀 localStorage 的 rc_cc3（創角頁自己的暫存，那是「這台電腦的玩家」的外觀），會蓋掉別人的設定碼：建立的那一瞬間讓它讀不到 */
  const SP = Storage.prototype, gi = SP.getItem;
  SP.getItem = function (k) { return k === 'rc_cc3' ? null : gi.call(this, k); };
  try { window.CCEMBED(X, { getElementById: X.el, createElement: t => document.createElement(t), querySelectorAll: () => [] }); }
  finally { SP.getItem = gi; }
  await withTimeout(X.boot, 60000, 'cc boot');
  /* 等頭髮（最多 15 秒），不然會先看到光頭 */
  const t0 = performance.now();
  while (performance.now() - t0 < 15000) { const C = X.api && X.api.C, S = X.api && X.api.S; if (!C || C.hairObj || !S || (window.HAIRS && (window.HAIRS[S.sex][S.hair] || [1])[0] === 0)) break; await new Promise(ok => setTimeout(ok, 150)); }
  /* 等主角動作資料載完（主角 heroSet 跑完＝片段、Meshy、女性轉接都已就緒），不然片段會是空的 */
  const t1 = performance.now(); while (!(H.heroActs && H.heroActs.Idle) && performance.now() - t1 < 90000) await new Promise(ok => setTimeout(ok, 300));
  if (gen !== r.gen || !remotes.has(r.peer)) { disposeRoot(X.root && X.root()); return; }
  const root = X.root(); if (!root) return;
  const sex = X.api && X.api.S && X.api.S.sex === 'f' ? 'f' : 'm';
  disposeCC(r);
  root.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false; } });
  if (root.parent) root.parent.remove(root);
  r.cc = X; r.root = root; r.sex = sex; r.ccLook = code;
  if (r.body) { r.g.remove(r.body); r.body = null; }
  r.g.add(root);
  buildActs(r);
  setupGrip(r); attachSword(r);
  try { H.ccSRGB(root); } catch (e) {}
  r.cur = null; playAnim(r, true);
}
function disposeRoot(root) {
  if (!root) return;
  if (root.parent) root.parent.remove(root);
  root.traverse(o => { if (o.geometry && o.geometry !== (SB_GEO && SB_GEO.b) && o.geometry !== (SB_GEO && SB_GEO.h)) o.geometry.dispose(); if (o.material && o.userData.mpShared !== 1) for (const m of [].concat(o.material)) { if (!m || m.userData.mpShared) continue; for (const k of ['map', 'normalMap', 'roughnessMap', 'alphaMap', 'emissiveMap']) if (m[k] && m[k].dispose) m[k].dispose(); m.dispose(); } });
}
function disposeCC(r) {
  if (r.sword && r.sword.parent) r.sword.parent.remove(r.sword); r.sword = null;
  if (r.mix) { r.mix.stopAllAction(); r.mix = null; } r.acts = null; r.cur = null; r.grip = null;
  if (r.root) { disposeRoot(r.root); r.root = null; } r.cc = null;
  if (!r.body && r.g) { r.body = simpleBody(); r.g.add(r.body); }
}

/* 動作：跟主角 heroSet 同一套片段與轉接（舊測試身體片段＋骨頭方向修正、Meshy 片段、女性轉接、髖高換算）。
   解析好的片段依「性別＋髖高（0.01 為單位）」快取，同樣身形的人共用（AnimationClip 可以給多個 mixer 共用） */
const CLIPC = {};
function clipSet(sex, k, NN) {
  const key = sex + Math.round(k * 100); if (CLIPC[key]) return CLIPC[key];
  const ready = !!(H.HCJ && H.heroActs && H.heroActs.Idle);   /* 主角動作還沒載完：這次照建，但不快取 */
  const THREE = H.THREE, out = {}, RT = H.RTC[sex];
  const keep = c => { c.tracks = c.tracks.filter(t => NN.has(THREE.PropertyBinding.parseTrackName(t.name).nodeName)); return c; };
  const HCJ = H.HCJ || {};
  for (const n in HCJ) { try { const c = THREE.AnimationClip.parse(HCJ[n]); if (RT) H.rtClip(c, RT); keep(c); if (Math.abs(k - 1) > .005) for (const t of c.tracks) if (/Hips\.position$/.test(t.name)) for (let i = 0; i < t.values.length; i++) t.values[i] *= k; out[n] = c; } catch (e) {} }
  const MHJ = H.MHJ, MHF = H.MHF;
  if (MHJ && (sex === 'm' || (sex === 'f' && MHF)) && !/oldmh/.test(location.search)) {
    const f = k * .71327 / .4316;
    for (const n in MHJ) { try { const c = sex === 'f' ? MHF(MHJ[n]) : THREE.AnimationClip.parse(MHJ[n]); keep(c); if (sex === 'm') for (const t of c.tracks) if (/Hips\.position$/.test(t.name)) for (let i = 0; i < t.values.length; i++) t.values[i] *= f; out[n] = c; } catch (e) {} }
    for (const kk in H.MHMAP) if (out[H.MHMAP[kk]]) out[kk] = out[H.MHMAP[kk]];
  }
  if (ready) CLIPC[key] = out;
  return out;
}
function buildActs(r) {
  const THREE = H.THREE, root = r.root;
  if (root.userData.hipK == null) { let hb = null; root.traverse(o => { if (o.isBone && /Hips$/.test(o.name) && !hb) hb = o; }); root.userData.hipK = hb ? hb.position.y / .71327 : 1; }
  const NN = new Set(); root.traverse(o => NN.add(o.name));
  const clips = clipSet(r.sex, Math.round(root.userData.hipK * 100) / 100, NN);
  r.mix = new THREE.AnimationMixer(root); r.acts = {};
  const byClip = new Map();
  for (const n in clips) { const c = clips[n]; let a = byClip.get(c); if (!a) { a = r.mix.clipAction(c); byClip.set(c, a); } r.acts[n] = a; }
}
/* 右手握劍（同主角 gripSetup：四指繞劍柄方向彎、拇指扣過來） */
const GRIPA = [1.25, 1.45, .95], GRIPT = [.35, .45, .35];
function setupGrip(r) {
  const THREE = H.THREE, root = r.root; r.grip = null;
  const RT = H.RTC[r.sex]; r.handc = RT && RT.mixamorigRightHand ? new THREE.Quaternion().fromArray(RT.mixamorigRightHand) : new THREE.Quaternion();
  let h = null; const by = {}; root.traverse(o => { if (o.isBone) { by[o.name] = o; if (/RightHand$/.test(o.name) && !h) h = o; } }); if (!h) return; r.hand = h;
  root.updateMatrixWorld(true);
  const hq = h.getWorldQuaternion(new THREE.Quaternion()).invert(), bq = new THREE.Quaternion(), L = [];
  const add = (b, axH, ang) => { bq.copy(hq).multiply(b.getWorldQuaternion(new THREE.Quaternion())); const ax = axH.clone().applyQuaternion(bq.clone().invert()).normalize(); L.push({ b, rest: b.quaternion.clone(), ax, ang }); };
  const AX = new THREE.Vector3(0, 0, 1).applyQuaternion(r.handc.clone().invert());
  for (const F of ['Index', 'Middle', 'Ring', 'Pinky']) for (let j = 1; j <= 3; j++) { const b = by['mixamorigRightHand' + F + j]; if (b) add(b, AX, GRIPA[j - 1]); }
  for (let j = 1; j <= 3; j++) { const b = by['mixamorigRightHandThumb' + j]; if (b) add(b, new THREE.Vector3(0, 1, 0), GRIPT[j - 1]); }
  r.grip = L.length ? L : null;
}
let GQ = null;
function gripTick(r) { if (!r.grip) return; for (let i = 0; i < r.grip.length; i++) { const g = r.grip[i]; GQ.setFromAxisAngle(g.ax, g.ang); g.b.quaternion.copy(g.rest).multiply(GQ); } }
/* 劍：複製主角手上那把（同模型、共用材質），照 cbHeroReady 的方法掛到右手 */
function attachSword(r) {
  const THREE = H.THREE, src = H.CB && H.CB.sword, h = r.hand; if (!src || !h) return;
  const sw = src.clone(true); sw.traverse(o => { o.userData.mpShared = 1; if (o.material) for (const m of [].concat(o.material)) if (m) m.userData.mpShared = 1; });
  sw.position.set(0, 0, 0); sw.quaternion.identity(); sw.rotation.set(Math.PI / 2, 0, 0);
  r.g.updateMatrixWorld(true); const ws = h.getWorldScale(new THREE.Vector3()), hs = r.g.getWorldScale(new THREE.Vector3());
  sw.scale.set(hs.x / ws.x, hs.y / ws.y, hs.z / ws.z); sw.position.set(0, .08 * hs.y / ws.y, .02 * hs.z / ws.z);
  const qi = r.handc.clone().invert(); sw.quaternion.premultiply(qi); sw.position.applyQuaternion(qi);
  h.add(sw); r.sword = sw;
}

/* ============================== 每格 ============================== */
let tAcc = 0;
function tick(dt) {
  if (!H) return;
  if (!GQ) GQ = new H.THREE.Quaternion();
  sendTick(dt);
  if (!RL.length) return;
  const now = performance.now(), P = H.P, sun = H.sun;
  for (let ri = 0; ri < RL.length; ri++) {
    const r = RL[ri];
    interp(r, now); animTick(r, now);
    const d = Math.hypot(r.x - P.X, r.y - P.Y), vis = d < FAR;
    if (vis !== r.vis) { r.vis = vis; r.g.visible = vis; }
    if (r.lab) { r.lab.X = r.x; r.lab.Y = r.y; r.lab.y = r.h + (r.root ? 2.15 : 2.0); }
    if (!vis) continue;
    r.g.position.set(r.x - 600, r.h, 550 - r.y); r.g.rotation.y = r.f;
    if (r.mix) {
      r.acc += dt;
      if (d < NEAR || ++r.skip >= 3) { r.skip = 0; r.mix.update(r.acc); r.acc = 0; if (d < NEAR) { gripTick(r); if (r.cc) { if (r.cc.key && sun) r.cc.key.position.copy(sun.position).sub(sun.target.position); try { r.cc.tick(dt); } catch (e) {} } } }
      if ((r.srgbT -= dt) <= 0) { r.srgbT = .5; if (r.root && !r.srgbDone) { try { H.ccSRGB(r.root); } catch (e) {} const C = r.cc && r.cc.api && r.cc.api.C; if (C && C.hairObj) r.srgbN = (r.srgbN || 0) + 1; if (r.srgbN > 2) r.srgbDone = true; } }
    }
  }
}
window.__mpTick = tick;

/* ============================== 啟動 ============================== */
window.RCMP = { dbg: () => ({ connected, building, queue: queue.length, sv: { ready: SV.ready, err: SV.err, okAt: SV.okAt }, stats: window.__sbStats && { sent: window.__sbStats.sent, recv: window.__sbStats.recv }, remotes: [...remotes.values()].map(r => ({ name: r.name, cc: !!r.cc, mix: !!r.mix, err: r.err || '', n: r.anim.n, x: r.x, y: r.y })) }), get connected() { return connected; }, get online() { return nOnline + (connected ? 1 : 0); }, remotes, save: () => save('force'), get save_() { return SV; }, off: OFF };
if (!OFF) {
  /* 雲端存檔與連線同時開始（不擋遊戲；失敗＝單機） */
  cloudInit().catch(e => { SV.err = (e && (e.code || e.message)) || 'error'; LOG('雲端存檔停用（照常存在本機）', SV.err); });
  hostP.then(() => {
    H.catOn.pl = true;
    applyPos();
    netInit().catch(e => { room = null; LOG('多人連線停用', e && e.message); hudUpd(); });
    setInterval(() => { keepPosLocal(); save('timer'); }, SAVE_MS);
    setInterval(keepPosLocal, 5000);
  });
} else {
  /* 關閉多人時仍保留「重整接續位置」（只用本機） */
  hostP.then(() => { applyPos(); setInterval(keepPosLocal, 5000); addEventListener('pagehide', keepPosLocal); });
}
