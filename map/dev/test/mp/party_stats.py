"""讀取 party_test.py 的 perf.json。用法：python3 party_stats.py 路徑 [路徑 ...]"""
import json
import math
import sys
from pathlib import Path
from statistics import median


def report(path):
    data = json.loads(Path(path).read_text())
    frames, shots, tasks = data['frames'], data['shots'], data['tasks']
    print(path, data['mode'], data['device'])
    print('截圖區間 ms', [round(s['end'] - s['start']) for s in shots])

    def outside(a, b):
        return not any(s['start'] < b and s['end'] > a for s in shots)

    # 第一幀預熱。只取開始與下一幀之間都沒有截圖的完整間隔。
    pairs = [(f, g) for f, g in zip(frames[1:], frames[2:]) if outside(f['start'], g['start'])]
    gaps = sorted(g['start'] - f['start'] for f, g in pairs)
    if not gaps:
        raise ValueError('沒有可分析的完整間隔')
    longs = [t for a, t in tasks if frames[1]['start'] <= a < frames[-1]['start'] and outside(a, a+t)]
    print('間隔數、P50、P95、長任務數、最長 ms', len(gaps), round(median(gaps), 1),
          round(gaps[math.ceil(.95*len(gaps))-1], 1), len(longs), max(longs, default=0))
    print('事件、DOM 處理、幀間隔、迴圈、同步等待、重疊長任務最大值 ms')
    for e in data['events']:
        i = next((j for j, f in enumerate(frames) if f['start'] >= e['end']), None)
        if i is None or i+1 >= len(frames) or not outside(frames[i]['start'], frames[i+1]['start']):
            print(e['name'], '無完整幀')
            continue
        f = frames[i]
        overlap = [t for a,t in tasks if a < f['end'] and a+t > f['start']]
        print(e['name'], round(e['end']-e['start'], 1) if e['start'] is not None else '—',
              round(frames[i+1]['start']-f['start'], 1), round(f['end']-f['start'], 1),
              round(f['done']-f['submitted'], 1) if data['mode']=='sync' else '—', max(overlap, default=0))


if __name__ == '__main__':
    for path in sys.argv[1:]:
        report(path)
