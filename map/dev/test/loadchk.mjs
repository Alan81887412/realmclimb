// 載入檢查：PAGE=/gh/index.html node loadchk.mjs  → 404、頁面錯誤、模型失敗、載完時間
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
import puppeteer from '/home/claude/lab/node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js';
const ROOT='/home/claude/map';
const MIME={'.html':'text/html','.js':'text/javascript','.json':'application/json','.jpg':'image/jpeg','.png':'image/png','.bin':'application/octet-stream'};
const miss=[];let nreq=0,maxPar=0,cur=0;
const srv=http.createServer((q,r)=>{const f=path.join(ROOT,decodeURIComponent(q.url.split('?')[0]));nreq++;if(!fs.existsSync(f)||fs.statSync(f).isDirectory()){miss.push(q.url);r.writeHead(404);return r.end()}cur++;maxPar=Math.max(maxPar,cur);r.on('finish',()=>cur--);r.writeHead(200,{'Content-Type':MIME[path.extname(f)]||'application/octet-stream'});fs.createReadStream(f).pipe(r)}).listen(0);
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:true,protocolTimeout:1800000,args:['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']});
const p=await b.newPage();await p.setViewport({width:960,height:540});await p.setRequestInterception(true);
p.on('request',q=>{const u=q.url();const loc=/three(\.min)?\.js$/.test(u)&&/r128|0\.128/.test(u)?'/home/claude/map/v6/_t/three.min.js':/GLTFLoader\.js/.test(u)?'/home/claude/map/v6/_t/GLTFLoader.js':/SkeletonUtils\.js/.test(u)?'/home/claude/map/v6/_t/SkeletonUtils.js':null;if(loc)q.respond({status:200,contentType:'text/javascript',body:fs.readFileSync(loc)});else if(/^https?:\/\/(?!127\.0\.0\.1)/.test(u))q.respond({status:404,body:''});else q.continue()});
const logs=[];p.on('pageerror',e=>logs.push('PAGEERR '+e.message));p.on('console',m=>{const t=m.text();if(/err|fail|ok|404/i.test(t))logs.push(t.slice(0,200))});
const t0=Date.now();
await p.goto(`http://127.0.0.1:${srv.address().port}${process.env.PAGE||'/gh/index.html'}?go&q=low`,{timeout:600000});
await p.waitForFunction('window.__ok',{timeout:900000,polling:500});
await p.waitForFunction('window.__dbg.heroActs&&window.__dbg.heroActs["1H_Melee_Attack_Chop"]',{timeout:600000,polling:500});
// 等所有模型請求停下來
const tq=Date.now();for(let i=0;i<200;i++){await new Promise(o=>setTimeout(o,2000));const g=await p.evaluate(()=>window.__gate&&window.__gate());if(i%10==0)console.log('t',Math.round((Date.now()-tq)/1000),JSON.stringify(g).slice(0,160));if(g&&g.LN===0&&g.LQ===0)break}
const gt=await p.evaluate(()=>window.__gate&&window.__gate());console.log("GATE",JSON.stringify(gt));const st=await p.evaluate(()=>{let mesh=0,tex=0,box=0;const S=window.__dbg&&window.__dbg.heroRoot;let hair=0;if(S)S.traverse(o=>{if(o.isMesh&&/h\d|hair/i.test(o.name+o.parent?.name))hair++});return{hair,mem:performance.memory?Math.round(performance.memory.usedJSHeapSize/1e6):0}});
console.log(JSON.stringify({sec:Math.round((Date.now()-t0)/1000),nreq,maxPar,miss:miss.slice(0,20),...st}));
console.log(logs.slice(0,40).join('\n'));
await b.close();srv.close();
