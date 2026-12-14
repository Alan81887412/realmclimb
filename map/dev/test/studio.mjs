// 動作攝影棚：只留主角，灰底＋地格，固定相機看側面／正面，逐格拍指定片段
// CLIPS='[["R:SS attack",0,2.33,8],...]' VIEW=side|front|both OUT=資料夾 ROOT=/home/claude/map PAGE=/gh4/index.html node studio.mjs
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
import puppeteer from '/home/claude/lab/node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js';
const ROOT = process.env.ROOT || "/home/claude/map";
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.jpg': 'image/jpeg', '.png': 'image/png' };
const srv = http.createServer((q, r) => { const f = path.join(ROOT, decodeURIComponent(q.url.split('?')[0])); if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(r); }).listen(0);
const W = +(process.env.W || 360), H = +(process.env.H || 360), OUT = process.env.OUT; fs.mkdirSync(OUT, { recursive: true });
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: true, protocolTimeout: 1800000, args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--js-flags=--max-old-space-size=6000'] });
const p = await b.newPage(); await p.setViewport({ width: W, height: H });
await p.setRequestInterception(true);
p.on('request', q => { const u = q.url(); const loc = /three(\.min)?\.js$/.test(u) && /r128|0\.128/.test(u) ? '/home/claude/map/v6/_t/three.min.js' : /0\.128\.0\/examples\/js\/loaders\/GLTFLoader\.js/.test(u) ? '/home/claude/map/v6/_t/GLTFLoader.js' : /0\.128\.0\/examples\/js\/utils\/SkeletonUtils\.js/.test(u) ? '/home/claude/map/v6/_t/SkeletonUtils.js' : null; if (loc) q.respond({ status: 200, contentType: 'text/javascript', body: fs.readFileSync(loc) }); else if (/^https?:\/\/(?!127\.0\.0\.1)/.test(u)) q.respond({ status: 404, body: '' }); else q.continue(); });
const logs = []; p.on('pageerror', e => logs.push('PAGEERR ' + e.message));
await p.goto(`http://127.0.0.1:${srv.address().port}${process.env.PAGE || "/gh4/index.html"}?go&q=low`, { timeout: 600000 });
await p.waitForFunction('window.__ok&&window.__dbg.heroActs&&window.__dbg.heroActs["1H_Melee_Attack_Chop"]&&window.__dbg.CCH', { timeout: 900000, polling: 500 });
await new Promise(ok => setTimeout(ok, 3000));
await p.evaluate(() => { document.querySelectorAll('body>*:not(canvas)').forEach(e => e.style.display = 'none'); const d = __dbg; d.manual(true); d.teleport(250, 385); d.frame(3, 1 / 30);
  const S = d.scene, hero = d.heroRoot.parent; S.background = null; d.renderer.setClearColor(0xc9ced3, 1); S.fog = null;
  S.children.forEach(c => { if (c !== hero && !c.isLight) c.visible = false });
  const T = d.camera.position.constructor; const g = new THREE.GridHelper(8, 16, 0x555555, 0x888888); g.position.copy(hero.position); S.add(g); window.__G = g; });
const CL = JSON.parse(process.env.CLIPS), views = (process.env.VIEW || 'both') === 'both' ? ['side', 'front'] : [process.env.VIEW];
let idx = 0; const meta = [];
for (const [name, t0, t1, K, RD] of CL) { for (const v of views) { for (let k = 0; k < K; k++) {
  const t = Array.isArray(t0) ? t0[k] : t0 + (t1 - t0) * k / (K - 1); const rd = RD ? RD[k] : 0;
  const ok = await p.evaluate((name, t, v, rd) => { const d = __dbg; const a = d.heroActs[name]; if (!a) return 'no ' + name; a._mixer.stopAllAction(); a.reset(); a.setLoop(THREE.LoopOnce); a.clampWhenFinished = true; a.play(); a.weight = 1; a.time = Math.min(t, a.getClip().duration - 1e-4); a._mixer.update(0);
    const hero = d.heroRoot.parent; const h = d.P.head; const fx = Math.sin(h), fz = -Math.cos(h); if (window.__H0 == null) window.__H0 = hero.position.clone(); hero.position.copy(window.__H0); const P = hero.position.clone(); hero.position.x += fx * rd; hero.position.z += fz * rd; hero.updateMatrixWorld(true);   // 角色面向（地圖座標 → 世界：x=sin, z=-cos）
    const cam = d.camera; if (v === 'side') cam.position.set(P.x + fz * -3.3 + fx * 0.35, P.y + 0.95, P.z - fx * -3.3 + fz * 0.35); else cam.position.set(P.x + fx * 3.4 + fz * 1.0, P.y + 1.15, P.z + fz * 3.4 - fx * 1.0);
    cam.lookAt(P.x + fx * 0.35, P.y + 0.75, P.z + fz * 0.35); cam.fov = 40; cam.aspect = 1; cam.updateProjectionMatrix(); cam.updateMatrixWorld(); d.renderer.render(d.scene, cam); return 'ok' }, name, t, v, rd);
  if (ok !== 'ok') { console.log(ok); break }
  const f = `${OUT}/${String(idx).padStart(3, '0')}.jpg`; await p.screenshot({ path: f, type: 'jpeg', quality: 88 }); meta.push([f, name, v, +t.toFixed(3)]); idx++ } } }
fs.writeFileSync(`${OUT}/meta.json`, JSON.stringify(meta)); console.log(idx + ' frames', logs.join('\n'));
await b.close(); srv.close();
