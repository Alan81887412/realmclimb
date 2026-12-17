"""從任意目錄依序跑地圖回歸。需 Python Playwright、Chromium、Node、three@0.128.0 和 ws。
THREE、WS_PATH 可指定套件絕對路徑。預設使用本機假伺服器與 FAKE_SAVEV=1。
"""
import argparse
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import time

MAP = Path(__file__).resolve().parents[2]


def cases(out, quick, slow=False):
    py = sys.executable
    yield 'inject', [py, 'dev/combat/inject.py', '--check']
    yield 'pages', ['node', 'dev/test/pages.mjs']
    yield 'stamp', [py, 'dev/build/stamp.py', '--check']
    for name, folder in [('game', 'dev/game'), ('mp', 'mp'), ('mob', 'dev/test/mob'), ('perf', 'dev/test/perf')]:
        files = sorted(str(p.relative_to(MAP)) for p in (MAP / folder).glob('*.test.mjs'))
        # 目錄搬移或誤刪時明確失敗，不讓空的 node --test 改跑其他目錄。
        yield 'node-' + name, ['node', '--test', *files] if files else None
    yield 'smoke', [py, 'dev/test/smoke/smoke.py']
    yield 'account_test', [py, 'dev/test/mp/account_test.py']
    yield 'save_test', [py, 'dev/test/mp/save_test.py', str(out / 'save')] + (['--light'] if quick else [])
    yield 'party_test', [py, 'dev/test/mp/party_test.py', str(out / 'party')]
    if slow:
        yield 'party_weak', [py, 'dev/test/mp/party_weak.py', str(out / 'weak')]
    yield 'dialog_invite', [py, 'dev/test/mp/dialog_invite.py']
    yield 'tutorial_test', [py, 'dev/game/tutorial_test.py']
    yield 'browser_test', [py, 'dev/game/browser_test.py']
    for quality in (['low'] if quick else ['low', 'mid', 'high']):
        yield 'chase-' + quality, [py, 'dev/test/mob/chase.py', '--quality', quality]
    if slow:
        for quality in ('low', 'mid', 'high'):
            yield 'survey-' + quality, [py, 'dev/test/mob/chase.py', '--survey', '--quality', quality,
                                       '--out', str(out / 'survey' / quality)]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--quick', action='store_true', help='存檔僅跑輕量頁，追擊僅跑 low，其餘照跑')
    parser.add_argument('--slow', action='store_true', help='加跑三人組隊與聊天弱網測試、三畫質全圖追擊普查')
    parser.add_argument('--out', type=Path, help='測試紀錄與截圖目錄，預設建立獨立暫存目錄')
    args = parser.parse_args()
    out = args.out.resolve() if args.out else Path(tempfile.mkdtemp(prefix='rc-tests-'))
    out.mkdir(parents=True, exist_ok=True)
    env = dict(os.environ, PYTHONDONTWRITEBYTECODE='1', PYTHONUNBUFFERED='1')
    env.pop('PYTHONOPTIMIZE', None)  # 各測試仰賴 assert
    env.setdefault('FAKE_SAVEV', '1')
    results = []
    start = time.monotonic()
    print(f"紀錄 {out}  FAKE_SAVEV={env['FAKE_SAVEV']}", flush=True)
    for name, cmd in cases(out, args.quick, args.slow):
        log = out / (name + '.log')
        print(f'執行 {name}  {log}', flush=True)
        before = time.monotonic()
        with log.open('w', encoding='utf-8') as f:
            try:
                if not cmd:
                    raise FileNotFoundError('找不到 *.test.mjs')
                # 組隊邀請有時限，沿用 party_test 的無繪圖模式，保留逐幀更新與同步。
                child = env.copy()
                if name == 'party_test':
                    child.setdefault('NO_RENDER', '1')
                code = subprocess.run(cmd, cwd=MAP, env=child, stdout=f, stderr=subprocess.STDOUT).returncode
            except OSError as e:
                print(e, file=f)
                code = 1
        results.append((name, code, time.monotonic() - before))
        if code:
            print('\n'.join(log.read_text(errors='replace').splitlines()[-25:]), flush=True)

    failed = sum(code != 0 for _, code, _ in results)
    lines = [f'{name:<18} {("FAIL " + str(code)) if code else "PASS":<10} {sec:7.1f} s'
             for name, code, sec in results]
    lines.append(f'通過 {len(results)-failed}/{len(results)}，失敗 {failed}，總計 {time.monotonic()-start:.1f} s')
    summary = '\n'.join(lines)
    print(summary)
    (out / 'summary.txt').write_text(summary + '\n', encoding='utf-8')
    return int(bool(failed))


if __name__ == '__main__':
    sys.exit(main())
