// 戰鬥錄影：SCN=情境.js OUT=輸出資料夾 [W H QS] node cbcap.mjs
// 情境檔在頁面裡定義 window.__scn={n:格數, setup:async()=>{}, at:(i)=>{} 每格前執行}
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; const require_fs = f => fs.readFileSync(f, 'utf8');
import puppeteer from '/home/claude/lab/node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js';
const ROOT = process.env.ROOT || "/home/claude/map";
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.jpg': 'image/jpeg', '.png': 'image/png' };
const srv = http.createServer((q, r) => { const f = path.join(ROOT, decodeURIComponent(q.url.split('?')[0])); if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(r); }).listen(0);
const W = +(process.env.W || 960), H = +(process.env.H || 540), OUT = process.env.OUT;
fs.mkdirSync(OUT, { recursive: true });
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: true, protocolTimeout: 1800000, args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--js-flags=--max-old-space-size=6000', '--autoplay-policy=no-user-gesture-required'] });
const p = await b.newPage(); await p.setViewport({ width: W, height: H });
await p.setRequestInterception(true);
p.on('request', q => { const u = q.url(); const loc = /three(\.min)?\.js$/.test(u) && /r128|0\.128/.test(u) ? '/home/claude/map/v6/_t/three.min.js' : /0\.128\.0\/examples\/js\/loaders\/GLTFLoader\.js/.test(u) ? '/home/claude/map/v6/_t/GLTFLoader.js' : /0\.128\.0\/examples\/js\/utils\/SkeletonUtils\.js/.test(u) ? '/home/claude/map/v6/_t/SkeletonUtils.js' : null; if (loc) q.respond({ status: 200, contentType: 'text/javascript', body: fs.readFileSync(loc) }); else if (/^https?:\/\/(?!127\.0\.0\.1)/.test(u)) q.respond({ status: 404, body: '' }); else q.continue(); });
const logs = []; p.on('pageerror', e => logs.push('PAGEERR ' + e.message)); p.on('console', m => { const t = m.text(); if (/ERR|fail|scn|house/i.test(t)) logs.push(/^scn/.test(t) ? t : t.slice(0, 300)); });
await p.goto(`http://127.0.0.1:${srv.address().port}${process.env.PAGE||"/v6/index.html"}?go&q=low${process.env.QS || ''}`, { timeout: 600000 });
await p.waitForFunction('window.__ok', { timeout: 900000, polling: 500 });
await p.waitForFunction('window.__dbg.heroActs&&window.__dbg.heroActs["1H_Melee_Attack_Chop"]', { timeout: 600000, polling: 500 });
await new Promise(ok => setTimeout(ok, 4000));
await p.evaluate(() => { document.querySelectorAll('.pn,#bMus,#mm,#hud,#help,#fps').forEach(e => e.style.display = 'none'); });

await p.evaluate(() => { document.querySelectorAll('.pn,#bMus,#mm,#hud,#help,#fps').forEach(e => e.style.display = 'none'); document.querySelectorAll('body > div').forEach(e=>{const cs=getComputedStyle(e);if((cs.position==='fixed'||cs.position==='absolute')&&!e.querySelector('canvas'))e.style.display='none'}); });
await p.evaluate(async () => { const d=__dbg; d.manual(true); d.teleport(+((window.__TX)||250), 385); d.frame(10,1/30); window.__Y0 = d.P.head + 2.3; });
const N = +(process.env.N || 240);
const EV = { 15:'atk', 27:'atk', 39:'atk', 80:'heavy', 92:'release', 140:'atk', 148:'heavy', 152:'release', 200:'skill5' };
for (let f = 0; f < N; f++) {
  await p.evaluate((ev) => { const d=__dbg; if(ev==='atk')d.tryAttack(); if(ev==='heavy')d.tryHeavy(); if(ev==='release')d.releaseHeavy(); if(ev==='skill5')d.trySkill(5);
    d.frame(1,1/30); const h=d.hero.position, Y=window.__Y0; d.camera.position.set(h.x+Math.sin(Y)*3.6, h.y+1.25, h.z-Math.cos(Y)*3.6); d.camera.lookAt(h.x, h.y+.85, h.z); d.camera.updateMatrixWorld(); d.renderer.render(d.scene, d.camera); }, EV[f] || '');
  await p.screenshot({ path: `${OUT}/f${String(f).padStart(4,'0')}.jpg`, type: 'jpeg', quality: 88 });
}
console.log(logs.join('\n'));
await b.close(); srv.close();
