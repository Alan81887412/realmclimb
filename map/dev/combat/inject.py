"""以同目錄的 combat.js 更新地圖，或比對、取回整個戰鬥區塊。"""
import argparse
from pathlib import Path
import subprocess
from tempfile import NamedTemporaryFile

SOURCE = Path(__file__).parent / 'combat.js'
DEFAULT = Path(__file__).parents[2] / 'index.html'
BEGIN = '// ===== COMBAT BEGIN ====='
END = '// ===== COMBAT END ====='


def replace(path, text):
    # 同目錄寫完才換名，避免網頁讀到半份檔案。
    f = NamedTemporaryFile(dir=path.parent, delete=False)
    tmp = Path(f.name)
    try:
        with f:
            f.write(text.encode('utf-8'))
        if path.exists():
            tmp.chmod(path.stat().st_mode)
        tmp.replace(path)
    finally:
        tmp.unlink(missing_ok=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--check', action='store_true', help='只比對，不寫入')
    parser.add_argument('args', nargs='*', metavar='[extract] [index.html]')
    opts = parser.parse_args()
    extract = opts.args[:1] == ['extract']
    paths = opts.args[1:] if extract else opts.args
    if len(paths) > 1 or (extract and opts.check):
        parser.error('用法為 inject.py [extract | --check] [index.html]')

    target = Path(paths[0]) if paths else DEFAULT
    html = target.read_bytes().decode('utf-8')
    start = html.index(BEGIN)
    end = html.index(END, start) + len(END)
    block = html[start:end]
    if extract:
        replace(SOURCE, block + '\n')
        return 0

    # 檔尾換行在結束標記之外，區塊內的空白與換行則逐字比對。
    source = SOURCE.read_bytes().decode('utf-8').removesuffix('\n')
    if opts.check:
        if source == block:
            print('戰鬥區塊一致')
            return 0
        i = next((i for i, (a, b) in enumerate(zip(source, block)) if a != b),
                 min(len(source), len(block)))
        line = source.count('\n', 0, i) + 1
        col = i - source.rfind('\n', 0, i)
        print(f'區塊第 {line} 行第 {col} 字不同，combat.js {source[i:i+40]!r}，地圖 {block[i:i+40]!r}')
        return 1

    if not (source.startswith(BEGIN) and source.endswith(END)):
        parser.error('combat.js 缺少完整的戰鬥區塊標記')
    updated = html[:start] + source + html[end:]
    left = updated.rindex('<script>', 0, start) + len('<script>')
    right = updated.index('</script>', left)
    if right < start + len(source):
        parser.error('戰鬥區塊超出主程式範圍')
    script = updated[left:right].encode('utf-8')
    if subprocess.run(['node', '--check'], input=script).returncode:
        print('語法檢查失敗，未寫入地圖')
        return 1
    replace(target, updated)
    print('語法檢查通過，已更新地圖')
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
