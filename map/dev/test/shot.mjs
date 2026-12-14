// 戰鬥錄影：SCN=情境.js OUT=輸出資料夾 [W H QS] node cbcap.mjs
// 情境檔在頁面裡定義 window.__scn={n:格數, setup:async()=>{}, at:(i)=>{} 每格前執行}
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; const require_fs = f => fs.readFileSync(f, 'utf8');
import puppeteer from '/home/claude/lab/node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js';
const ROOT = '/home/claude/map';
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.jpg': 'image/jpeg', '.png': 'image/png' };
const srv = http.createServer((q, r) => { const f = path.join(ROOT, decodeURIComponent(q.url.split('?')[0])); if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(r); }).listen(0);
const W = +(process.env.W || 960), H = +(process.env.H || 540), OUT = process.env.OUT;
fs.mkdirSync(OUT, { recursive: true });
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: true, protocolTimeout: 1800000, args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--js-flags=--max-old-space-size=6000', '--autoplay-policy=no-user-gesture-required'] });
const p = await b.newPage(); await p.setViewport({ width: W, height: H });
await p.setRequestInterception(true);
p.on('request', q => { const u = q.url(); const loc = /three(\.min)?\.js$/.test(u) && /r128|0\.128/.test(u) ? '/home/claude/map/v6/_t/three.min.js' : /0\.128\.0\/examples\/js\/loaders\/GLTFLoader\.js/.test(u) ? '/home/claude/map/v6/_t/GLTFLoader.js' : /0\.128\.0\/examples\/js\/utils\/SkeletonUtils\.js/.test(u) ? '/home/claude/map/v6/_t/SkeletonUtils.js' : null; if (loc) q.respond({ status: 200, contentType: 'text/javascript', body: fs.readFileSync(loc) }); else if (/^https?:\/\/(?!127\.0\.0\.1)/.test(u)) q.respond({ status: 404, body: '' }); else q.continue(); });
const logs = []; p.on('pageerror', e => logs.push('PAGEERR ' + e.message)); p.on('console', m => { const t = m.text(); if (/ERR|fail|scn|house/i.test(t)) logs.push(t.slice(0, 300)); });
await p.goto(`http://127.0.0.1:${srv.address().port}${process.env.PAGE||"/v6/index.html"}?go&q=low${process.env.QS || ''}`, { timeout: 600000 });
await p.waitForFunction('window.__ok', { timeout: 900000, polling: 500 });
await p.waitForFunction('window.__dbg.heroActs&&window.__dbg.heroActs["1H_Melee_Attack_Chop"]', { timeout: 600000, polling: 500 });
await new Promise(ok => setTimeout(ok, 4000));
await p.evaluate(() => { document.querySelectorAll('.pn,#bMus,#mm,#hud,#help,#fps').forEach(e => e.style.display = 'none'); });
const info = await p.evaluate(() => { const d=__dbg; return { cc: !!d.CCH, root: d.heroRoot && d.heroRoot.name, kids: (()=>{let n=0,h=0;d.heroRoot.traverse(o=>{if(o.isMesh)n++});return n})(), hipK: d.heroRoot.userData.hipK }; });
console.log(JSON.stringify(info));
if (process.env.EVAL) await p.evaluate(process.env.EVAL);
if (process.env.EVALF) { await p.evaluate(require_fs(process.env.EVALF)); await p.waitForFunction('window.__feet', { timeout: 600000, polling: 500 }); }
await p.evaluate(() => __dbg.manual(true));
const shots = JSON.parse(process.env.SHOTS || '[[0,0.2,3.2,"a"]]');
for (const [yaw, pitch, dist, name, act] of shots) {
  await p.evaluate((yaw, pitch, dist, act) => { const d=__dbg; d.cam.yaw = d.P.head + yaw; d.cam.pitch = pitch; d.cam.dist = dist; if (act==="atk") d.tryAttack(); if (act==="blk") d.cbPress && 0; for (let i = 0; i < (act==="atk"?7:8); i++) d.frame(1, 1 / 30); }, yaw, pitch, dist, act);
  if (process.env.POST) await p.evaluate(process.env.POST, name);
  await p.screenshot({ path: `${OUT}/${name}.jpg`, type: 'jpeg', quality: 92 });
}
console.log(logs.join('\n'));
await b.close(); srv.close();
