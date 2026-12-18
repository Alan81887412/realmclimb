"""把共用胸椎座標系的修正寫回既有姿勢表，不在遊戲中判斷髮型或幀號。"""

import gzip, json, struct, subprocess, sys
from pathlib import Path
import numpy as np

raw = gzip.decompress(
    subprocess.check_output(["git", "show", "7c30b4b:map/m/wolf_f.dat"])
)
count, n, v, extra = struct.unpack_from("<4I", raw)
assert (count, v) == (746, 3469)
start = 16 + count * 144 * 4
wide = np.frombuffer(raw, "<u4", extra, start)
large = np.frombuffer(raw, "<i2", extra, start + 4 * extra)
inset = raw[start + 6 * extra :][: 6 * n]
offsets = np.frombuffer(raw, "i1", count * v * 3, start + 6 * extra + 6 * n).astype(
    "<i2"
)
offsets[wide] = large
# 以第 1142 點為中心，11 mm 內等量移動，至 30 mm 以平滑曲線收斂到零。
for i, x, y, z in json.loads(Path(__file__).with_name("seam.json").read_text()):
    offsets.reshape(count, v, 3)[744, i] += (x, y, z)
wide = np.where(abs(offsets) > 127)[0].astype("<u4")
binary = (
    struct.pack("<4I", count, n, v, len(wide))
    + raw[16:start]
    + wide.tobytes()
    + offsets[wide].tobytes()
    + inset
    + offsets.astype("i1").tobytes()
)
Path(sys.argv[1]).write_bytes(gzip.compress(binary, compresslevel=6, mtime=0))
