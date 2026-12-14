"""比對 T14 前的灰狼與目前版本，並檢查夜鉤猞。執行環境同 record.py。"""
import subprocess
from pathlib import Path
from record import ROOT, run


def check(page):
    path = 'map/dev/animation/pounce.mjs'
    before = subprocess.check_output(
        ['git', 'show', '2ec5ce9c7fd918e9b183e757056a516db3e58557:' + path], cwd=ROOT
    )
    page.route('**/pounce_before.mjs', lambda route: route.fulfill(
        body=before, content_type='text/javascript'))
    source = Path(__file__).with_suffix('.mjs').read_text()
    page.evaluate('async () => {' + source + '}')


if __name__ == '__main__':
    run(check)
