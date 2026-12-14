// 生物攝影棚：只留一隻生物，灰底地格，側面＋斜前，照片段的腳步速度前進（看腳有沒有踩實）
// SP=wolf CLIPS='["wolf_gallop","M_wolf_run_fight_forward"]' SEC=3 OUT=資料夾 PAGE=/gh6/index.html node mobstudio.mjs
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
import puppeteer from '/home/claude/lab/node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js';
const ROOT = process.env.ROOT || "/home/claude/map";
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.jpg': 'image/jpeg', '.png': 'image/png' };
const srv = http.createServer((q, r) => { const f = path.join(ROOT, decodeURIComponent(q.url.split('?')[0])); if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(r); }).listen(0);
const W = +(process.env.W || 480), H = +(process.env.H || 300), OUT = process.env.OUT, SEC = +(process.env.SEC || 3), FPS = 30, SP = process.env.SP || 'wolf'; fs.mkdirSync(OUT, { recursive: true });
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: true, protocolTimeout: 1800000, args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--js-flags=--max-old-space-size=6000'] });
const p = await b.newPage(); await p.setViewport({ width: W, height: H }); await p.setRequestInterception(true);
p.on('request', q => { const u = q.url(); const loc = /three(\.min)?\.js$/.test(u) && /r128|0\.128/.test(u) ? '/home/claude/map/v6/_t/three.min.js' : /GLTFLoader\.js/.test(u) ? '/home/claude/map/v6/_t/GLTFLoader.js' : /SkeletonUtils\.js/.test(u) ? '/home/claude/map/v6/_t/SkeletonUtils.js' : null; if (loc) q.respond({ status: 200, contentType: 'text/javascript', body: fs.readFileSync(loc) }); else if (/^https?:\/\/(?!127\.0\.0\.1)/.test(u)) q.respond({ status: 404, body: '' }); else q.continue(); });
const CL = JSON.parse(process.env.CLIPS);
await p.goto(`http://127.0.0.1:${srv.address().port}${process.env.PAGE || "/gh6/index.html"}?go&q=low`, { timeout: 600000 });
await p.waitForFunction((sp, c) => window.__ok && window.__dbg.MOBS && window.__dbg.MOBS.some(m => m.sp === sp && m.acts && c.every(n => m.acts[n])), { timeout: 900000, polling: 1000 }, SP, CL);
// 已校正的灰狼步態直接採用逐腳量測。其他物種仍用舊估計。
const support=SP==='wolf'?JSON.parse(fs.readFileSync(new URL('../out/wolf_support.json',import.meta.url),'utf8')):null;
const info = await p.evaluate((sp, CL, support) => { document.querySelectorAll('body>*:not(canvas)').forEach(e => e.style.display = 'none'); const d = __dbg; d.manual(true); const m = d.MOBS.find(m => m.sp === sp); window.__M = m; const S = d.scene; S.background = null; d.renderer.setClearColor(0xc9ced3, 1); S.fog = null;
  const G = m.g; G.traverse(o => { o.frustumCulled = false }); G.visible = true; S.children.forEach(c => { if (c !== G && !c.isLight) c.visible = false }); G.rotation.set(0, 0, 0); G.position.set(0, 300, 0); const g = new THREE.GridHelper(40, 80, 0x555555, 0x8a8a8a); g.position.set(0, 300, 0); S.add(g); window.__GR = g;
  const toes = []; G.traverse(o => { if (o.isBone && /toe/i.test(o.name) && !o.children.some(k => k.isBone)) toes.push(o) }); window.__T = toes; const v = new THREE.Vector3(); const out = {};
  // 量腳步速度：每格取最低的腳，算它相對身體往後的速度，取中位數；順便量最低腳高（貼地偏移）
  for (const n of CL) { const a = m.acts[n], D = a.getClip().duration; const fit=support?.clips[n];
    if(fit){
      if(Math.abs(fit.duration-D)>.0001)throw Error('灰狼片段長度已變動，請重新量測 '+n);
      const ratio=G.scale.x/support.scale;
      out[n]={D,vz:-fit.speed*ratio,vx:0,lo:-fit.floor*ratio};continue
    }
    m.mix.stopAllAction(); a.reset(); a.setLoop(THREE.LoopRepeat); a.play(); const N = 120, P = []; for (let i = 0; i <= N; i++) { a.time = D * i / N % D; m.mix.update(0); G.updateMatrixWorld(true); P.push(toes.map(t => { t.getWorldPosition(v); return [v.x, v.y - 300, v.z] })) }
    const sp = []; let lo = 9; for (let i = 1; i <= N; i++) { let k = 0; for (let j = 1; j < toes.length; j++) if (P[i][j][1] < P[i][k][1]) k = j; lo = Math.min(lo, P[i][k][1]); const dz = (P[i][k][2] - P[i - 1][k][2]) / (D / N), dx = (P[i][k][0] - P[i - 1][k][0]) / (D / N); sp.push([dz, dx]) }
    const zs = sp.map(s => s[0]).sort((a, b) => a - b), xs = sp.map(s => s[1]).sort((a, b) => a - b); out[n] = { D, vz: zs[N >> 1], vx: xs[N >> 1], lo } }
  return { toes: toes.map(t => t.name), scale: G.scale.x, out } }, SP, CL, support);
console.log(JSON.stringify(info));
let idx = 0; const meta = [];
for (const n of CL) { const o = info.out[n]; const loop = !/dead|jump|skill|leap|bite|snap|death|hit|alert/i.test(n);
  for (const view of ['side', 'quarter']) { for (let f = 0; f < SEC * FPS; f++) { const t = f / FPS;
    await p.evaluate((n, t, view, o, loop) => { const d = __dbg, m = window.__M, G = m.g, a = m.acts[n], D = o.D; m.mix.stopAllAction(); a.reset(); a.play(); a.time = loop ? t % D : Math.min(t, D - 1e-3); m.mix.update(0);
      const mv = loop ? t : 0; G.position.set(-o.vx * mv, 300 - o.lo, -o.vz * mv); G.updateMatrixWorld(true); if (!window.__HB) G.traverse(o => { if (o.isBone && o.name === 'hips') window.__HB = o }); const hb = window.__HB.getWorldPosition(new THREE.Vector3()); const P = loop ? G.position : new THREE.Vector3(hb.x, G.position.y, hb.z), c = d.camera; const ty = loop ? 300.7 : Math.max(300.7, hb.y - 0.3); window.__GR.position.set(Math.round(P.x / 2) * 2, 300, Math.round(P.z / 2) * 2);
      if (view === 'side') c.position.set(P.x + 4.6, 301.0, P.z); else c.position.set(P.x + 2.8, 301.5, P.z + 3.8 * Math.sign(-o.vz || 1)); c.lookAt(P.x, ty, P.z); c.fov = 40; c.aspect = innerWidth / innerHeight; c.updateProjectionMatrix(); c.updateMatrixWorld(); d.renderer.render(d.scene, c) }, n, t, view, o, loop);
    const file = `${OUT}/${String(idx).padStart(4, '0')}.jpg`; await p.screenshot({ path: file, type: 'jpeg', quality: 88 }); meta.push([file, n, view, t]); idx++ } } }
fs.writeFileSync(`${OUT}/meta.json`, JSON.stringify({ meta, info })); console.log(idx, 'frames'); await b.close(); srv.close();
