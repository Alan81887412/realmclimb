"""以 Basis Universal 1.16.3 製作高畫質 KTX2。原圖保留給低畫質與失敗回退。"""
import hashlib
import json
import os
import subprocess
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[2] / 'm'
DEST = ROOT / 'ktx'
DEST.mkdir(exist_ok=True)
entries = {}
jobs = {}
for path in sorted([*ROOT.glob('*.json'), *(ROOT / 'hq').glob('*.json')]):
    if not (path.parent.name=='hq' or path.stem.endswith(('n','c')) or path.stem in ('A07','A08','A18','A18P','A35','A35P','W3')):
        continue
    data = json.loads(path.read_text())
    if not isinstance(data,dict): continue
    for mat in data.get('materials', []):
        for normal, ref in [(False, mat.get('pbrMetallicRoughness',{}).get('baseColorTexture')), (True,mat.get('normalTexture'))]:
            if not ref:
                continue
            file = path.parent / data['images'][data['textures'][ref['index']]['source']]['uri']
            if file.suffix!='.jpg' or not file.exists():
                continue
            with Image.open(file) as tex:
                if min(tex.size)<1024:
                    continue
            key=hashlib.sha256(file.read_bytes()+bytes([normal])).hexdigest()[:16]
            entries[file.relative_to(ROOT).as_posix()]=key
            jobs.setdefault(key,(file,normal))

def encode(key):
    file,normal=jobs[key]
    dest=DEST/(key+'.ktx2')
    if not dest.exists():
        tmp=dest.with_suffix('.tmp.ktx2')
        cmd=[os.getenv('BASISU','basisu'),'-ktx2','-mipmap','-q','235','-comp_level','1','-no_multithreading']
        if normal:
            cmd+=['-normal_map']
        subprocess.run(cmd+['-file',str(file),'-output_file',str(tmp)],check=True,stdout=subprocess.DEVNULL)
        tmp.replace(dest)
    print(file.name,dest.stat().st_size,flush=True)

if __name__=='__main__':
    print(len(jobs), '張')
    with ThreadPoolExecutor(int(os.getenv('JOBS',3))) as pool:
        list(pool.map(encode,sorted(jobs,key=lambda k:(jobs[k][0].parent==ROOT, jobs[k][0].name))))
    (DEST/'index.json').write_text(json.dumps(entries,indent=2,sort_keys=True)+'\n')
