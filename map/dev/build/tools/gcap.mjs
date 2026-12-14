// 遊戲測試：node gcap.mjs <站台資料夾> <輸出資料夾> <腳本檔.mjs>
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
import puppeteer from '/home/claude/lab/node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js';
const SITE = path.resolve(process.argv[2]), OUT = path.resolve(process.argv[3]); fs.mkdirSync(OUT, { recursive: true });
const T = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.glb': 'model/gltf-binary', '.webp': 'image/webp', '.png': 'image/png', '.bin': 'application/octet-stream', '.ogg': 'audio/ogg', '.mp3': 'audio/mpeg', '.css': 'text/css' };
const srv = http.createServer((q, r) => { const f = path.join(SITE, decodeURIComponent(q.url.split('?')[0])); if (!f.startsWith(SITE) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'Content-Type': T[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(r); }).listen(0);
const br = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
const pg = await br.newPage(); await pg.setViewport({ width: 1280, height: 720 });
const logs = []; pg.on('console', m => { const t = m.text(); if (!/GL Driver|GPU stall/.test(t)) logs.push(t); }); pg.on('pageerror', e => logs.push('ERR ' + e.message));
await pg.evaluateOnNewDocument(() => { const real = Date.now.bind(Date); const r0 = real(); const h0 = (r0 / 60000 + 16.4) % 24; const want = +(new URLSearchParams(location.search).get('hour') || 11); const delta = ((want - h0 + 24) % 24) * 60000; Date.now = () => real() + delta; });
const base = `http://127.0.0.1:${srv.address().port}/`;
const script = (await import(path.resolve(process.argv[4]))).default;
try { await script({ pg, base, OUT, logs, fs, path }); } catch (e) { console.log('SCRIPT ERR', e.message); }
fs.writeFileSync(path.join(OUT, 'console.txt'), logs.join('\n'));
await br.close(); srv.close();
