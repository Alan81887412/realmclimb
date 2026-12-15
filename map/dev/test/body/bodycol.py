"""身體碰撞量測（12-15 body-col）。在儲存庫根目錄執行：
  flock /tmp/rc_browser.lock python3 map/dev/test/body/bodycol.py [--seeds 7 11] [--shots 輸出前綴]
需求同 smoke.py（Python Playwright、chromium、THREE 指向 three@0.128.0）。
每個情境重新載入頁面，固定亂數，跑 300 格（1/30 秒＝10 秒），bodycol.js 逐格統計：
  hmF 主角↔生物膠囊重疊 >10 cm 的格數（騰空不算）、airHM 騰空撲擊穿過主角的格數、mmF 生物↔生物重疊的「對×格」、
  clipF 生物身體中線 5 點卡進牆／樹／建築的格數、kbClip 生物被擊退時卡牆、heroKbWall 主角被擊退時卡牆、
  under 掉到地形下、landHero／landClip 撲擊與衝撞落點壓在主角身上／卡進障礙、passThru 衝撞從主角身體穿過去。
情境：corpse 回歸（傳送落點不可在活狼身體裡；貼著狼側身擊殺後 16 個方向要走得出去）、field 空地、wallM 生物貼著城牆被主角打、wallH 主角背靠城牆被圍、dock 碼頭甲板、lynx 夜鉤猞＋灰狼。
"""
import argparse, base64, json, os, sys, threading
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from shutil import which
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[4]
HERE = Path(__file__).resolve().parent
KEYS = ['hmF', 'hmMax', 'airHM', 'mmF', 'mmMax', 'clipF', 'kbF', 'kbClip', 'heroKbF', 'heroKbWall',
        'under', 'landN', 'landHero', 'landClip', 'passThru', 'p50', 'p95']


class Quiet(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument('--seeds', type=int, nargs='+', default=[7, 11])
    ap.add_argument('--shots', help='wallH 第一個種子在 45/90/150/210 格截圖，存成 <前綴>_wallH_<seed>_<格>.jpg')
    a = ap.parse_args()
    base = Path(os.environ.get('THREE') or ROOT / 'node_modules/three')
    files = {'https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js': base / 'build/three.min.js',
             **{f'https://cdn.jsdelivr.net/npm/three@0.128.0/{p}': base / p
                for p in ('examples/js/loaders/GLTFLoader.js', 'examples/js/utils/SkeletonUtils.js')}}
    js = (HERE / 'bodycol.js').read_text(encoding='utf-8')
    runs = []
    for s in a.seeds:
        runs += [dict(scn='field', sp=dict(wolf=3, boar=2), seed=s), dict(scn='wallM', sp=dict(wolf=3, boar=2), seed=s),
                 dict(scn='wallH', sp=dict(wolf=3, boar=2), seed=s,
                      shotAt=[45, 90, 150, 210] if a.shots and s == a.seeds[0] else []),
                 dict(scn='dock', sp=dict(wolf=3), seed=s), dict(scn='lynx', sp=dict(lynx=1, wolf=2), seed=s)]
    runs.append(dict(scn='corpse'))   # 回歸：貼著狼側身擊殺後步行離開
    rows, errors = [], []
    with ThreadingHTTPServer(('127.0.0.1', 0), partial(Quiet, directory=str(ROOT))) as srv, sync_playwright() as pw:
        threading.Thread(target=srv.serve_forever, daemon=True).start()
        br = pw.chromium.launch(executable_path=which('chromium'), args=['--enable-unsafe-swiftshader'])
        for arg in runs:
            pg = br.new_page(viewport={'width': 960, 'height': 540})
            pg.on('pageerror', lambda e: errors.append(str(e)))
            # Codex #104：頁面初始化（生物朝向、出生點、動畫時間、mobInit 的冷卻）也用帶種子的亂數，同種子重跑才會一樣
            pg.add_init_script('(()=>{let s=%d;Math.random=()=>{s|=0;s=s+0x6D2B79F5|0;let t=Math.imul(s^s>>>15,1|s);'
                               't=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}})()' % (arg.get('seed', 1) * 7919))
            for src in files:
                pg.route(src, lambda r: r.fulfill(path=files[r.request.url], content_type='application/javascript'))
            pg.route('https://fonts.googleapis.com/**', lambda r: r.fulfill(body='', content_type='text/css'))
            pg.goto(f'http://127.0.0.1:{srv.server_port}/map/index.html?go&q=low', wait_until='domcontentloaded')
            pg.wait_for_function("()=>{const d=window.__dbg;if(!d)return false;d.manual(true);"
                                 "return d.heroActs?.Idle&&(d.creaturesReady||d.MOBS.some(m=>m.sp==='ibex'))}", polling=100, timeout=180000)
            r = pg.evaluate(js, arg)
            for f, url, _ in r.pop('shots', None) or []:
                Path(f"{a.shots}_{r['scn']}_{arg['seed']}_{f}.jpg").write_bytes(base64.b64decode(url.split(',', 1)[1]))
            if r['scn'] == 'corpse':
                print('corpse', r, flush=True)
                if not r['ok']:
                    errors.append('貼狼擊殺後走不出去 ' + json.dumps(r))
                pg.close()
                continue
            rows.append(r)
            print(f"{r['scn']:6} " + ' '.join(f'{k}={r.get(k)}' for k in KEYS), flush=True)
            pg.close()
        br.close()
    tot = {k: sum(r.get(k, 0) for r in rows) for k in KEYS if not k.endswith('Max') and k not in ('p50', 'p95')}
    print('合計', json.dumps(tot, ensure_ascii=False))
    for e in errors:
        print(e, file=sys.stderr)
    return 1 if errors else 0


if __name__ == '__main__':
    sys.exit(main())
