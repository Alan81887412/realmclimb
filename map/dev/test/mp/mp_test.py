"""多人連線＋雲端存檔：無頭瀏覽器（玩家 A）＋假玩家 bot.mjs（玩家 B，照 room.js 訊息格式）互看＋存讀測試。
本機假中繼／假 Supabase（fake_server.mjs），不連正式伺服器。記憶體有限（一頁約 3 GB），所以只開一個瀏覽器頁面。
用法（在 map/ 的上一層＝儲存庫根目錄）：
  PATH=/tmp/smk/bin:$PATH THREE=<three@0.128.0 目錄> WS_PATH=<ws 套件目錄> python3 map/dev/test/mp/mp_test.py [輸出資料夾]
需 Python Playwright、Chromium、node 與 ws 套件（npm install ws）。"""
import json, os, subprocess, sys, threading, time
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path
from shutil import which
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / 'smoke'))
import smoke
from playwright.sync_api import sync_playwright

OUT = Path(sys.argv[1] if len(sys.argv) > 1 else '/tmp/mpout'); OUT.mkdir(parents=True, exist_ok=True)
PORT = int(os.getenv("MPPORT", "18787"))
srv = subprocess.Popen(['node', str(HERE / 'fake_server.mjs'), str(PORT)], env={**os.environ}, stdout=open(OUT / 'server.log', 'w'), stderr=subprocess.STDOUT)
time.sleep(0.8)
files = smoke.scripts()
LOOK_F = 'eyJzZXgiOiJmIiwiaGFpciI6MiwiaGFpckNvbG9yIjo3fQ=='  # {"sex":"f","hair":2,"hairColor":7}
fails = []
def check(c, msg):
    print(time.strftime('%X'), ('通過 ' if c else '失敗 ') + msg, flush=True)
    if not c: fails.append(msg)

def open_page(b, port, name, look, qs=''):
    ctx = b.new_context(viewport={'width': 640, 'height': 360})
    init = f"if(!localStorage.getItem('rc_name'))localStorage.setItem('rc_name',{json.dumps(name)});"
    if look: init += f"if(!localStorage.getItem('rc_look'))localStorage.setItem('rc_look',{json.dumps(look)});"
    ctx.add_init_script(init)
    return ctx

def goto(ctx, port, qs=''):
    p = ctx.new_page(); errs = []
    p.on('pageerror', lambda e: errs.append(e.stack or str(e)))
    p.on('console', lambda m: errs.append(m.text[:300]) if m.type == 'error' else (print('  [console]', m.text[:200]) if m.text.startswith('[mp]') else None))
    for src in files: p.route(src, lambda r: r.fulfill(path=files[r.request.url], content_type='application/javascript'))
    p.route('**/test/fake-supabase/client.js', lambda r: r.fulfill(path=str(HERE / 'fake_client.js'), content_type='application/javascript'))
    p.route('https://fonts.googleapis.com/**', lambda r: r.fulfill(body='', content_type='text/css'))
    p.route('https://accounts.google.com/**', lambda r: r.fulfill(body='', status=404))
    url = (f'http://127.0.0.1:{port}/map/index.html?go&q=low&mp=1&relay=ws://127.0.0.1:{PORT}/room/realmclimb-08&sbfake=http://127.0.0.1:{PORT}' + qs)
    p.goto(url, wait_until='domcontentloaded')
    p.wait_for_function("()=>window.__dbg&&window.__dbg.heroActs&&window.__dbg.heroActs.Idle&&window.__mpHost", polling=300, timeout=240000)
    p.evaluate("()=>{const R=window.__dbg.renderer;if(!R.__r0){R.__r0=R.render;R.render=()=>{}}}")   # 不截圖時不畫，兩頁同時跑才跑得動
    print(time.strftime('%X'), '頁面就緒', flush=True)
    return p, errs

def shot(p, path):
    p.set_viewport_size({'width': 960, 'height': 540})
    p.evaluate("()=>{const R=window.__dbg.renderer;R.render=R.__r0;for(const id of ['info','tools','mm','help'])document.getElementById(id).style.visibility='hidden'}"); time.sleep(1.5)
    p.screenshot(path=path)
    p.evaluate("()=>{const R=window.__dbg.renderer;R.render=()=>{};for(const id of ['info','tools','mm','help'])document.getElementById(id).style.visibility=''}")
    p.set_viewport_size({'width': 640, 'height': 360})

import queue as _q
def rss():
    out = subprocess.run(['ps', '-eo', 'rss,comm'], capture_output=True, text=True).stdout
    return sum(int(l.split()[0]) for l in out.splitlines()[1:] if 'chrom' in l) // 1024

try:
    with ThreadingHTTPServer(('127.0.0.1', 0), partial(smoke.Local, directory=str(smoke.ROOT))) as hs, sync_playwright() as pw:
        threading.Thread(target=hs.serve_forever, daemon=True).start()
        port = hs.server_port
        b = pw.chromium.launch(executable_path=which('chromium'), args=['--enable-unsafe-swiftshader'])
        cA = open_page(b, port, '阿蘭測試', None)
        A, eA = goto(cA, port, '&nopos')
        A.evaluate("()=>{const d=window.__dbg;d.teleport(560,240);d.P.head=Math.PI/2;d.cam.yaw=Math.PI/2+.5;d.cam.dist=6;d.cam.pitch=.18}")
        g = lambda X, Y: A.evaluate(f"()=>window.__mpHost.walkTop({X},{Y},window.__mpHost.walkTop({X},{Y},-99)+.4)")
        m0 = rss()
        bot = subprocess.Popen(['node', str(HERE / 'bot.mjs'), f'ws://127.0.0.1:{PORT}/room/realmclimb-08', '小美測試', LOOK_F], stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True, env={**os.environ})
        rx = _q.Queue(); threading.Thread(target=lambda: [rx.put(l) for l in bot.stdout], daemon=True).start()
        def bsend(d): bot.stdin.write(json.dumps(d, ensure_ascii=False) + '\n'); bot.stdin.flush()
        h0 = g(565, 240); bsend({'s': [565, 240, round(h0, 2), -1.57, 'Idle', 0, 1, 0, 0]})
        try: A.wait_for_function("()=>RCMP.connected&&RCMP.remotes.size===1&&[...RCMP.remotes.values()][0].mix", polling=500, timeout=150000)
        except Exception as e: print('等待逾時', A.evaluate("()=>RCMP.dbg()")); raise
        time.sleep(1.5)
        print(time.strftime('%X'), f'完整外觀建好，瀏覽器記憶體 {m0} → {rss()} MB', flush=True)
        st = A.evaluate("()=>{const r=[...RCMP.remotes.values()][0];return {name:r.name,sex:r.sex,x:r.x,y:r.y,h:r.h,anim:r.anim.n,clip:r.cur&&r.cur.getClip().name,hud:document.getElementById('mpHud').textContent,ground:window.__mpHost.walkTop(r.x,r.y,r.h+.5),hair:!!(r.cc&&r.cc.api.C.hairObj),sword:!!r.sword}}")
        print('A 看到 B：', st)
        check(st['name'] == '小美測試', 'A 看到 B 的名字')
        check(st['sex'] == 'f' and st['hair'], 'A 看到 B 是女性外觀、有頭髮（照設定碼）')
        check(st['sword'], 'B 手上有劍')
        check(abs(st['x'] - 565) < .05 and abs(st['y'] - 240) < .05, 'A 看到 B 的位置正確')
        check(abs(st['h'] - st['ground']) < .1, 'B 在 A 畫面上貼地（不浮空不穿地）')
        check('線上 2 人' in st['hud'], '右上顯示線上 2 人')
        shot(A, str(OUT / '1_idle.png'))
        # B 跑步：每 0.1 秒送一次位置（往 +Y 跑 7 m/s），A 要平順跟上並播跑步
        Y = 240.0; samples = []; t0 = time.time()
        for i in range(30):
            Y += 0.7; bsend({'s': [565, round(Y, 2), round(g(565, Y), 2), 3.14, 'MH_RUN', round(i * .1 % .8, 2), 1.7, 0, 0]})
            time.sleep(0.1)
            if i % 3 == 2: samples.append(A.evaluate("()=>{const r=[...RCMP.remotes.values()][0];return [r.x,r.y,r.h,r.anim.n,r.cur&&r.cur.getClip().name]}"))
        print('B 跑步時 A 看到：', samples[-3:])
        check(samples[-1][1] - samples[0][1] > 4, f'A 看到 B 在移動（{samples[-1][1] - samples[0][1]:.1f} m）')
        check(all(b2[1] >= a2[1] - 0.01 for a2, b2 in zip(samples, samples[1:])), 'A 看到的 B 位置一路往前（內插不倒退）')
        check(samples[-1][4] == 'MH_RUN', 'A 看到 B 播跑步動作')
        shot(A, str(OUT / '2_run.png'))
        time.sleep(1.0)
        st = A.evaluate("()=>{const r=[...RCMP.remotes.values()][0];return {x:r.x,y:r.y,h:r.h,ground:window.__mpHost.walkTop(r.x,r.y,r.h+.5)}}")
        check(abs(st['y'] - Y) < .05, '停下後 A 看到 B 的位置與 B 一致')
        check(abs(st['h'] - st['ground']) < .1, '停下後 B 在 A 畫面上貼地')
        # B 攻擊（只播一次的片段）
        bsend({'s': [565, round(Y, 2), round(g(565, Y), 2), 3.14, 'MH_A1', 0, 1, 1, 1]})
        time.sleep(0.5)
        st = A.evaluate("()=>{const r=[...RCMP.remotes.values()][0];return {clip:r.cur&&r.cur.getClip().name,t:r.cur&&r.cur.time}}")
        print('B 攻擊時 A 播：', st)
        check(st['clip'] == 'MH_A1', 'A 看到 B 的攻擊動作')
        A.evaluate("()=>{const d=window.__dbg;d.P.X=565;d.P.Y="+str(Y-3.5)+";d.P.y=d.walkTop(565,"+str(Y-3.5)+",6.6);d.P.head=0;d.cam.yaw=0;d.cam.dist=3.2;d.cam.pitch=.1;d.hero.visible=false}")
        shot(A, str(OUT / '3_attack_close.png'))
        A.evaluate("()=>{window.__dbg.hero.visible=true}")
        bsend({'n': '小美改名'}); time.sleep(1)
        check(A.evaluate("()=>[...RCMP.remotes.values()][0].lab.d.textContent") == '小美改名', '改名字後 A 頭上名字跟著換')
        # A 跑步：B（bot）要收到 A 的位置、跑步片段，每秒約 10 次
        while not rx.empty(): rx.get()
        A.evaluate("()=>{const d=window.__dbg;d.teleport(560,240);d.P.head=Math.PI/2;d.cam.yaw=Math.PI/2}"); time.sleep(0.5)
        while not rx.empty(): rx.get()
        A.evaluate("()=>{window.__dbg.keys.KeyW=true}"); time.sleep(3); A.evaluate("()=>{window.__dbg.keys.KeyW=false}")
        time.sleep(0.5)
        msgs = []
        while not rx.empty():
            l = rx.get()
            if l.startswith('RX '): msgs.append(json.loads(l[3:]))
        ss = [m['d']['s'] for m in msgs if m.get('d') and 's' in m['d']]
        ap = A.evaluate("()=>{const P=window.__dbg.P;return [P.X,P.Y,P.y]}")
        print(f'B 收到 A 的狀態 {len(ss)} 則（3 秒）；最後：', ss[-1] if ss else None, ' A 實際：', ap)
        check(len(ss) >= 15, f'A 跑步時每秒送出約 8～10 次（3 秒 {len(ss)} 則）')
        check(bool(ss) and any(x[4] in ('MH_RUN', 'MH_WALK') for x in ss), 'B 收到 A 的跑步片段')
        check(bool(ss) and abs(ss[-1][0] - ap[0]) < .1 and abs(ss[-1][1] - ap[1]) < .1 and abs(ss[-1][2] - ap[2]) < .1, 'B 收到 A 停下後的位置')
        idn = [m['d'] for m in msgs if m.get('e') == 'p' and m.get('d') and ('n' in m['d'] or 'k' in m['d'])]   # 'f' 是 room.js 每 15 秒的保險快照（本來就含全部欄位）
        check(not idn, '名字、外觀沒有在移動時重複送')
        # B 離開
        bot.terminate(); bot.wait()
        A.wait_for_function("()=>RCMP.remotes.size===0", polling=300, timeout=20000)
        check('線上 1 人' in A.evaluate("()=>document.getElementById('mpHud').textContent"), 'B 離開後 A 顯示線上 1 人、B 的模型與名字移除')
        check(A.evaluate("()=>document.querySelectorAll('.mpName').length") == 0, 'B 的名牌已移除')
        # 存檔：A 改一個 rc_ 鍵、存檔、到雲端
        A.evaluate("()=>{localStorage.setItem('rc_testq',JSON.stringify({step:7}));window.__dbg.teleport(600,250)}")
        time.sleep(0.5)
        ok = A.evaluate("()=>RCMP.save()")
        players = json.loads(subprocess.run(['curl', '-s', f'http://127.0.0.1:{PORT}/debug/players'], capture_output=True, text=True).stdout)
        sv = [v['data'].get('map1') for v in players.values() if v['data'].get('map1', {}).get('ls', {}).get('rc_name') == '阿蘭測試']
        check(ok and sv and sv[0]['ls'].get('rc_testq') == '{"step":7}', '雲端存檔有 A 的 rc_ 鍵')
        check(sv and abs(sv[0]['pos']['X'] - 600) < 3, '雲端存檔有 A 的位置')
        # 離開頁面存檔（keepalive）：移動後直接關分頁，雲端要更新
        A.evaluate("()=>{window.__dbg.teleport(610,260);localStorage.setItem('rc_testq',JSON.stringify({step:8}))}"); time.sleep(0.3)
        A.close(run_before_unload=True); time.sleep(1.5)
        players = json.loads(subprocess.run(['curl', '-s', f'http://127.0.0.1:{PORT}/debug/players'], capture_output=True, text=True).stdout)
        sv = [v['data'].get('map1') for v in players.values() if v['data'].get('map1', {}).get('ls', {}).get('rc_name') == '阿蘭測試']
        check(sv and sv[0]['ls'].get('rc_testq') == '{"step":8}' and abs(sv[0]['pos']['X'] - 610) < 3, '關分頁時存檔（keepalive）')
        # 同一瀏覽器重整接續（本機資料還在）
        A1, eA1 = goto(cA, port)
        time.sleep(2)
        r = A1.evaluate("()=>({X:window.__dbg.P.X,Y:window.__dbg.P.Y})")
        check(abs(r['X'] - 610) < 4 and abs(r['Y'] - 260) < 4, f'重整後回到上次位置 {r}')
        A1.close()
        # 本機 rc_ 資料不見（登入還在）→ 從雲端讀回
        A2p = cA.new_page(); A2p.goto(f'http://127.0.0.1:{port}/map/mp/')
        A2p.evaluate("()=>{for(const k of Object.keys(localStorage))if(k.startsWith('rc_')||k.startsWith('mp_'))localStorage.removeItem(k)}"); A2p.close()
        A2, eA2 = goto(cA, port)
        for i in range(120):   # 雲端比本機新時會自動重新載入一次
            try:
                if A2.evaluate("()=>!!(localStorage.getItem('rc_testq')&&window.__mpHost&&window.__dbg&&window.__dbg.heroActs.Idle)"): break
            except Exception: pass
            time.sleep(1)
        time.sleep(2)
        r = A2.evaluate("()=>({q:localStorage.getItem('rc_testq'),name:localStorage.getItem('rc_name'),X:window.__dbg.P.X,Y:window.__dbg.P.Y})")
        print('本機資料清掉後重開：', r)
        check(r['q'] == '{"step":8}' and r['name'] == '阿蘭測試', '本機資料不見時從雲端讀回 rc_ 鍵')
        check(abs(r['X'] - 610) < 4 and abs(r['Y'] - 260) < 4, '從雲端讀回位置')
        errs = [e for e in eA + eA1 + eA2 if 'Failed to load resource' not in e]
        check(not errs, '沒有頁面錯誤' + ('：' + ' | '.join(errs[:5]) if errs else ''))
        b.close()
finally:
    srv.terminate()
    try: bot.terminate()
    except Exception: pass
print('全部通過' if not fails else f'{len(fails)} 項失敗')
sys.exit(1 if fails else 0)
