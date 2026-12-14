"""從儲存庫根目錄執行，THREE 與 Chromium 設定同 dev/test/wolf/record.py。"""
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / 'test/wolf'))
from record import run, ROOT

target = ROOT / 'map/c/lynx_meshy.json'


def bake(page):
    result = page.evaluate("""async verifyOnly => {
      const mod = await import('../../assets_src/lynx_meshy/attacks.mjs')
      return mod.build(verifyOnly)
    }""", '--verify' in sys.argv)
    if result:
        data = json.loads(target.read_text())
        data.update(result)
        assert len({c['uuid'] for c in data.values()}) == len(data)
        target.write_text(json.dumps(data, separators=(',', ':')) + '\n')


if __name__ == '__main__':
    run(bake)
