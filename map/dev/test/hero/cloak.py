"""短肩披穿模驗收。從 map 執行 python3 dev/test/hero/cloak.py --out /tmp/cloak。"""
import argparse
import base64
import json
import sys
import threading
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path
from shutil import which

from playwright.sync_api import sync_playwright

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / 'smoke'))
from smoke import Local, ROOT, scripts

LOOKS = {'m1': ('m', 1), 'f14': ('f', 14), 'f201': ('f', 201)}
EXTRA_LOOKS = {'m24': ('m', 24), 'm25': ('m', 25), 'f2': ('f', 2), 'f5': ('f', 5)}
SWORDS = ['plain', 'steel', 'copper']

STAGES = {
    'back': '背劍', 'draw': '拔劍', 'raise': '直劈起手', 'chop': '直劈判定',
    'sheathe': '收劍', 'pick': '舉鎬', 'hit1': '第一敲', 'hit2': '第二敲', 'return': '換回劍',
}


def gallery(args):
    """純靜態對照頁，離線開啟，不需要另架伺服器。"""
    note = '已檢查指定的披肩節點' if args.cloak_node else '基準模式，未檢查披肩模型是否存在'
    html = ['''<!doctype html><html lang="zh-Hant"><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>狼皮披肩動作對照</title>
<style>
body{background:#14191f;color:#eee;font:16px system-ui;max-width:1400px;margin:auto;padding:1em}
a{color:#f8d598} h2{position:sticky;top:0;background:#14191f;padding:.5em 0}
div{display:grid;grid-template-columns:repeat(3,1fr);gap:4px}img{width:100%;display:block}
</style><h1 id="top">狼皮披肩動作對照</h1>''', f'<p>{note}。依序為正面、持劍側、背面。點圖看原尺寸。</p>']
    links, groups = [], []
    for look in args.looks:
        for width in args.widths:
            for sword in args.swords:
                key = f'{look}-{width}-{sword}'
                label = f'{look} · 肩寬 {width}% · {sword}'
                links.append(f'<a href="#{key}">{label}</a>')
                groups.append(f'<h2 id="{key}">{label}　<a href="#top">回目錄</a></h2>')
                for stage, title in STAGES.items():
                    groups.append(f'<h3>{title}</h3><div>')
                    for view in ['front', 'side', 'back']:
                        file = f'{key}/{stage}-{view}.jpg'
                        groups.append(f'<a href="{file}"><img loading="lazy" src="{file}" alt="{title} {view}"></a>')
                    groups.append('</div>')
    html.extend(['<div>', *links, '</div>', *groups, '</html>'])
    (args.out / 'index.html').write_text('\n'.join(html), encoding='utf-8')


TIMES = dict(idle=.5, walk=.2, run=.7, sprint=.4, roll=.5, rise=.5, jump=.7, land=.2,
             a1=.4, a2=.5, a3=.4, heavy=.4, dash=.4, quake=.5, flurry=.6, flurry2=.2,
             pierce=.7, block=.5, draw=.5, sheathe=.5, mine=.5, hit=.5, hurt=.4, fall=1, spin=.5)


def motion(page, path, steps):
    path.mkdir(parents=True, exist_ok=True)
    page.evaluate("cloakQA.equip('plain')")
    page.evaluate((HERE / 'cloak_motion.js').read_text())
    (path / 'motion.json').write_text(page.evaluate('s=>extract(s)', steps))
    for key, t in TIMES.items():
        if key == 'mine':
            continue
        images = page.evaluate('([k,t])=>{testPose(k,t);return cloakQA.views()}', [key, t])
        for view, data in images.items():
            (path / f'{key}-{view}.jpg').write_bytes(base64.b64decode(data.split(',')[1]))


def capture(browser, url, args, look, width):
    sex, hair = (LOOKS | EXTRA_LOOKS)[look]
    page = browser.new_page(viewport={'width': args.size, 'height': args.size})
    errors = []
    # 存檔用髮型選單位置，載入後另以實際素材 ID 驗證。
    look_data = dict(sex=sex, hair={1: 0, 2: 0, 5: 2, 24: 8, 25: 9, 14: 8, 201: 10}[hair], shoulder=width / 100)
    encoded = base64.b64encode(json.dumps(look_data).encode()).decode()
    page.add_init_script(f"localStorage.rc_name='披肩驗收';localStorage.rc_look='{encoded}'")
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('console', lambda m: errors.append(m.text) if 'Shader Error' in m.text else None)
    files = scripts()
    for src in files:
        page.route(src, lambda r: r.fulfill(path=files[r.request.url], content_type='application/javascript'))
    page.route('https://fonts.googleapis.com/**', lambda r: r.fulfill(body='', content_type='text/css'))
    page.route('https://accounts.google.com/**', lambda r: r.abort())
    try:
        page.goto(url, wait_until='domcontentloaded')
        page.wait_for_function("""() => {
          const d = window.__dbg
          if (!d) return false
          d.manual(true)
          return d.sceneryReady && d.heroActs?.Idle && d.CCH?.api && window.__mine && window.__inv
        }""", timeout=150000, polling=200)
        page.evaluate((HERE / 'cloak.js').read_text(), [sex, hair, width / 100, args.cloak_node])
        if args.motion:
            motion(page, args.out / f'{look}-{width}-plain', args.steps)
        for sword in args.swords:
            path = args.out / f'{look}-{width}-{sword}'
            path.mkdir(parents=True, exist_ok=True)
            print(path, flush=True)
            page.evaluate('s => cloakQA.equip(s)', sword)
            rows = []
            for stage in STAGES:
                row = page.evaluate('s => cloakQA.shot(s)', stage)
                for view, data in row.pop('images').items():
                    (path / f'{stage}-{view}.jpg').write_bytes(base64.b64decode(data.split(',')[1]))
                rows.append(row)
            if errors:
                raise RuntimeError(errors)
            (path / 'poses.json').write_text(json.dumps(rows, ensure_ascii=False, indent=2))
    finally:
        page.close()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--out', type=Path, required=True)
    parser.add_argument('--looks', nargs='+', choices=LOOKS | EXTRA_LOOKS, default=list(LOOKS))
    parser.add_argument('--widths', nargs='+', type=int, choices=[85, 115], default=[85, 115])
    parser.add_argument('--swords', nargs='+', choices=SWORDS, default=SWORDS)
    parser.add_argument('--size', type=int, default=640)
    parser.add_argument('--cloak-node', help='接入後必須載入的披肩節點名稱')
    parser.add_argument('--motion', action='store_true', help='另取動畫關鍵幀與身體、披肩、骨架資料')
    parser.add_argument('--steps',type=int,default=10,help='每個片段取 steps+1 幀')
    args = parser.parse_args()
    if args.steps<1: parser.error('steps 要大於零')
    if args.motion:
        args.cloak_node = 'cloak_wolf'
        args.swords = ['plain']
    with ThreadingHTTPServer(('127.0.0.1', 0), partial(Local, directory=str(ROOT))) as server, sync_playwright() as pw:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        browser = pw.chromium.launch(executable_path=which('chromium'), args=['--enable-unsafe-swiftshader'])
        url = f'http://127.0.0.1:{server.server_port}/map/index.html?go&q=low&mp=0&nopos'
        if args.motion:
            url += "&cloakFit=1"
        for look in args.looks:
            for width in args.widths:
                capture(browser, url, args, look, width)
        browser.close()
        server.shutdown()
    gallery(args)


if __name__ == '__main__':
    main()
