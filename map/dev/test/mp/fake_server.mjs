/* 多人連線＋雲端存檔的本機測試伺服器（只給測試用）：
   - WebSocket /room/<名稱>：照 relay/src/index.js 的協定（hello → welcome／join／leave；m 轉發並加 from；ping → pong）
   - HTTP：假 Supabase（POST /auth/anon 匿名登入；POST /rest/v1/rpc/player_get|player_set|player_update，Authorization: Bearer <token>）
   - GET /debug/players：看存了什麼
   用法：NODE_PATH=<含 ws 套件的 node_modules> node fake_server.mjs <埠號>
   註解只用區塊註解。 */
import http from 'node:http';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { WebSocketServer } = require(process.env.WS_PATH || 'ws');

const port = Number(process.argv[2] ?? 8787);
const players = new Map(), tokens = new Map(); let nUser = 0;
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS' };
const json = (res, code, obj) => { res.writeHead(code, { 'Content-Type': 'application/json', ...cors }); res.end(JSON.stringify(obj)); };
const server = http.createServer((req, res) => {
  if (req.method === 'OPTIONS') { res.writeHead(204, cors); res.end(); return; }
  if (req.method === 'GET' && req.url === '/debug/players') return json(res, 200, Object.fromEntries(players));
  let body = ''; req.on('data', c => body += c); req.on('end', () => {
    let a = {}; try { a = body ? JSON.parse(body) : {}; } catch (e) {}
    if (req.url === '/auth/anon') { const id = '00000000-0000-4000-8000-' + String(++nUser).padStart(12, '0'); const tok = 'tok-' + id; tokens.set(tok, id); return json(res, 200, { user: { id }, access_token: tok }); }
    const m = /^\/rest\/v1\/rpc\/(\w+)$/.exec(req.url || ''); if (!m) return json(res, 404, { message: 'nf' });
    const uid = tokens.get(String(req.headers.authorization || '').replace(/^Bearer /, ''));
    if (!uid) return json(res, 401, { message: 'JWT invalid' });
    const fn = m[1];
    if (fn === 'player_get') { const p = players.get(uid); return json(res, 200, p ? p.data : null); }
    /* FAKE_SAVEV=1＝模擬已套用 save_version.sql：player_set 整列覆蓋時保留 map1／map1pos（B 段） */
    if (fn === 'player_set') { const old = players.get(uid); let d = { ...a.p_data };
      if (process.env.FAKE_SAVEV === '1' && old) { if (Object.keys(d).every(k => k === 'map1' || k === 'map1pos')) d = { ...old.data, ...d }; else for (const k of ['map1', 'map1pos']) if (!(k in d) && k in old.data) d[k] = old.data[k]; } players.set(uid, { data: d, at: Date.now() }); console.log('SET', uid, JSON.stringify(a.p_data).length); return json(res, 200, null); }
    if (fn === 'player_update') { const p = players.get(uid); if (!p) return json(res, 400, { code: 'P0001', message: 'not_found' }); Object.assign(p.data, a.p_patch); p.at = Date.now(); console.log('UPDATE', uid, JSON.stringify(a.p_patch).length, Object.keys(a.p_patch || {}).join('+'), req.headers['sec-fetch-mode'] || ''); return json(res, 200, null); }
    /* map/dev/docs/save_version.sql 的 player_save_v（環境變數 FAKE_SAVEV=1＝模擬已套用那份 SQL 才提供；預設沒有＝跟目前正式伺服器一樣） */
    if (fn === 'player_save_v' && process.env.FAKE_SAVEV === '1') {
      if (!players.has(uid)) players.set(uid, { data: {}, at: Date.now() });   /* 沒有列先建空列（不整列覆蓋） */
      const p = players.get(uid), K = a.p_key, PK = K + 'pos', P = a.p_patch || {};
      let takeProg = false, curSv = null;
      if (K in P) { const cur = p.data[K]; curSv = cur && /^[0-9]+$/.test(String(cur.sv)) ? +cur.sv : null;
        if (curSv != null && curSv > (+a.p_base || 0) && cur.dev !== a.p_dev) { console.log('SAVEV REJECT', uid, curSv, a.p_sv); return json(res, 200, { ok: false, sv: curSv, dev: cur.dev, t: cur.t }); }
        takeProg = curSv == null || curSv < +a.p_sv; }
      let takePos = false; const np = P[PK];
      if (np && typeof np === 'object') { const ck = p.data[K] || {}, eff = takeProg ? P[K].cid : ck.cid, cp = p.data[PK];
        const effSv = takeProg ? +a.p_sv : (+ck.sv || 0), effDev = takeProg ? a.p_dev : ck.dev, nsv = +np.sv || 0, csv2 = cp ? +cp.sv || 0 : 0;
        takePos = (!eff || np.cid === eff) && !(!takeProg && effSv > (+a.p_base || 0) && effDev !== a.p_dev) && nsv >= effSv
          && (!cp || cp.cid !== np.cid || nsv > csv2 || (nsv === csv2 && (+np.t || 0) > (+cp.t || 0))); }
      const q = { ...P }; delete q[K]; delete q[PK]; if (takeProg) q[K] = P[K]; if (takePos) q[PK] = np;
      Object.assign(p.data, q); p.at = Date.now(); console.log('SAVEV', uid, a.p_sv, takeProg ? 'map1+prog' : '', takePos ? 'pos' : '', req.headers['sec-fetch-mode'] || '');
      if (K in P && !takeProg) return json(res, 200, { ok: true, stale: true, sv: curSv, pos: takePos });
      return json(res, 200, { ok: true, sv: a.p_sv, pos: takePos }); }
    return json(res, 404, { code: 'PGRST202', message: 'no fn' });
  });
});
const wss = new WebSocketServer({ noServer: true });
const delay = Math.max(0, Number(process.env.MP_DELAY_MS) || 0);
const rooms = new Map();
/* 僅弱網測試啟用。每 25 次轉送捨棄一則遊戲訊息，延遲 150～400 ms。
   同一條線按序交付，連線關閉後不讓排隊中的訊息復活已離線的玩家。 */
const weak = process.env.MP_WEAK === '1';
const blocked = new Map();
let count = 0, lostChat = false, seed = Number(process.env.MP_SEED || 138) >>> 0;
function forward(ws, x, out, msg) {
  /* 週期丟包未必碰到聊天。另丟一次含第八句的連發更新，驗證後續能補齊。 */
  const burst = !lostChat && msg.d?.d?.say?.q?.length === 7;
  if (++count % 25 === 0 || burst) {
    if (burst) lostChat = true;
    console.log('DROP', count, msg.e, Object.keys(msg.d?.d || {}).join(','), burst ? 'burst' : '');
    return;
  }
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  const now = Date.now();
  const queue = x.queue ||= [];
  queue.push({ ws, out, due: now + 150 + seed % 251 });
  if (queue.length === 1) drain(x);
}
function drain(x) {
  while (x.queue.length) {
    const { ws, out, due } = x.queue[0], left = due - Date.now();
    if (left > 0) return setTimeout(drain, left, x);
    x.queue.shift();
    if (ws.readyState === 1 && x.readyState === 1) x.send(out);
  }
}
/* 父行程透過 stdin 指定 peer 與斷線毫秒數，不開控制用網路端點。 */
if (weak) {
  const { createInterface } = await import('node:readline');
  createInterface({ input: process.stdin }).on('line', line => {
    const [peer, ms] = line.split(' ');
    blocked.set(peer, Date.now() + Number(ms));
    for (const ws of wss.clients) if (ws.a?.peer === peer) ws.close(1012, 'test');
    console.log('CUT', peer, ms, count);
  });
}
server.on('upgrade', (req, sock, head) => {
  const m = /^\/room\/([A-Za-z0-9_-]{1,40})\/?$/.exec(req.url || ''); if (!m) { sock.destroy(); return; }
  wss.handleUpgrade(req, sock, head, ws => {
    const name = m[1]; if (!rooms.has(name)) rooms.set(name, new Set()); const R = rooms.get(name); ws.a = { hello: false }; R.add(ws);
    const others = () => [...R].filter(w => w !== ws && w.a.hello && !w.a.left);
    ws.on('message', raw => {
      const s = String(raw); if (s === 'ping') { ws.send('pong'); return; }
      let msg; try { msg = JSON.parse(s); } catch (e) { return; }
      if (!ws.a.hello) { if (msg.t !== 'hello' || typeof msg.peer !== 'string' || typeof msg.uid !== 'string') { ws.close(4005, 'bad_hello'); return; }
        if (weak && blocked.get(msg.peer) > Date.now()) { ws.close(1012, 'test'); return; }
        const dup = others().find(x => x.a.peer === msg.peer); if (dup) { dup.a.left = true; dup.close(4002, 'replaced'); for (const x of others()) x.send(JSON.stringify({ t: 'leave', peer: msg.peer })); }
        ws.a = { hello: true, peer: msg.peer, uid: msg.uid };
        ws.send(JSON.stringify({ t: 'welcome', peer: msg.peer, members: others().map(x => ({ peer: x.a.peer, uid: x.a.uid, guest: false, kind: 'viewer' })), now: Date.now() }));
        const jn = JSON.stringify({ t: 'join', member: { peer: msg.peer, uid: msg.uid, guest: false, kind: 'viewer' } }); for (const x of others()) x.send(jn);
        console.log('JOIN', name, msg.peer); return; }
      if (msg.t !== 'm' || typeof msg.e !== 'string') return;
      const out = JSON.stringify({ t: 'm', from: ws.a.peer, e: msg.e, d: msg.d });
      for (const x of others()) if (!msg.to || msg.to === '*' || msg.to === x.a.peer) {
        if (weak) forward(ws, x, out, msg);
        else if (delay) setTimeout(() => { if (x.readyState === 1) x.send(out); }, delay);
        else x.send(out);
      }
    });
    ws.on('close', () => { R.delete(ws); if (ws.a.hello && !ws.a.left) { ws.a.left = true; const lv = JSON.stringify({ t: 'leave', peer: ws.a.peer }); for (const x of R) if (x.a.hello) x.send(lv); console.log('LEAVE', name, ws.a.peer); } });
  });
});
server.listen(port, '127.0.0.1', () => console.log('fake server on', server.address().port));
