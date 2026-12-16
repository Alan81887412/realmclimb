/* 測試用「假玩家」：不用開第二個瀏覽器（記憶體不夠），直接照 room.js 的訊息格式連中繼。
   stdin 每行一個 JSON：presence 欄位的修改（例如 {"s":[...]}），會用 'p' 訊息送出；收到別人的訊息每則印一行 RX <JSON>。
   用法：WS_PATH=<ws 套件> node bot.mjs <ws 網址> <名字> <外觀設定碼> [編號] */
import { createRequire } from 'node:module';
import readline from 'node:readline';
const require = createRequire(import.meta.url);
const WebSocket = require(process.env.WS_PATH || 'ws');
const [url, name, look, tag = '1'] = process.argv.slice(2);   // tag：同時開兩個假玩家時區分 peer／uid
const peer = Date.now().toString(36).padStart(9, '0') + '-bot' + tag, uid = 'bot-uid-' + tag;
const st = { g: 'm1', n: name, k: look || '', s: [565, 240, 0, 0, 'Idle', 0, 1, 0, 0] };
let seq = 0, ok = false;
const ws = new WebSocket(url, { headers: { Origin: 'http://127.0.0.1' } });
const send = (e, d) => { if (ok) ws.send(JSON.stringify({ t: 'm', e, d })); };
const snap = () => send('f', { p: peer, u: uid, s: ++seq, d: st });
ws.on('open', () => ws.send(JSON.stringify({ t: 'hello', v: 1, peer, tab: peer, uid, guest: false, kind: 'viewer' })));
ws.on('message', raw => {
  const s = String(raw); if (s === 'pong') return; const m = JSON.parse(s);
  if (m.t === 'welcome') { ok = true; snap(); console.log('WELCOME', m.members.length); }
  else if (m.t === 'join') { setTimeout(snap, 100); }
  else if (m.t === 'm') { if (m.e === 'q') snap(); else console.log('RX ' + JSON.stringify({ e: m.e, d: m.d && m.d.d, t: Date.now() })); }
});
setInterval(() => send('p', { p: peer, u: uid, s: ++seq }), 2000);
readline.createInterface({ input: process.stdin }).on('line', l => { try { const d = JSON.parse(l); Object.assign(st, d); send('p', { p: peer, u: uid, s: ++seq, d }); } catch (e) {} });
