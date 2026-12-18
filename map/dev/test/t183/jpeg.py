"""只重排熵編碼，驗證逐像素相同。輸出目錄與輸入分開。"""

from pathlib import Path
import turbojpeg as tj
import sys, hashlib

src, out = map(Path, sys.argv[1:])
print("檔名,原始,循序,漸進,採用,像素SHA256")
for d in ["m", "g", "tex", "cc"]:
    for p in sorted((src / d).rglob("*.jpg")):
        raw = p.read_bytes()
        a = tj.transform(raw, optimize=True)
        b = tj.transform(raw, optimize=True, progressive=True)
        # 優先保留循序式，漸進式解碼必須留存整張圖的係數。
        best = min(raw, a, key=len)
        px = bytes(tj.decompress(raw))
        assert bytes(tj.decompress(best)) == px
        rel = p.relative_to(src)
        if len(best) < len(raw):
            (out / rel).parent.mkdir(parents=True, exist_ok=True)
            (out / rel).write_bytes(best)
        print(
            rel,
            len(raw),
            len(a),
            len(b),
            len(best),
            hashlib.sha256(px).hexdigest(),
            sep=",",
        )
