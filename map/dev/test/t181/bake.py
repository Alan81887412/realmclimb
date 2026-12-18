from probe import *
import json, gzip, numpy as np, struct

with sync_playwright() as p:
    for sex in sys.argv[1:] or "mf":
        rows = json.loads((D / (sex + "-before.json")).read_text())
        pick = [[r[0], 2 * r[1]] for r in rows if r[2] < -0.8 or r[7] > 24.5]
        if sex == "f":
            # 轉身時手臂橫跨肩線，補相鄰的半幀。
            pick.extend(
                [["MH_TURN", 27], ["MH_TURN", 29], ["MH_TURN", 32], ["MH_JUMP_AIR", 23]]
            )
        b, a = launch(p, "bake")
        a.evaluate(
            "params=>window.params=params", dict(sex=sex, hair=0, shots=pick, bake=True)
        )
        s = Path("hero.js").read_text()
        data = go(a, s)
        b.close()
        src = M / f"m/wolf_{sex}.dat"
        import subprocess

        raw = gzip.decompress(
            subprocess.check_output(
                ["git", "show", f"722633b:map/m/wolf_{sex}.dat"], cwd=M
            )
        )
        count, n, v, extra = struct.unpack_from("<4I", raw)
        feat = np.frombuffer(raw, "<f4", count * 144, 16).reshape(count, 144)
        start = 16 + feat.nbytes
        wide = np.frombuffer(raw, "<u4", extra, start)
        large = np.frombuffer(raw, "<i2", extra, start + 4 * extra)
        inset = raw[start + 6 * extra :][: 6 * n]
        offsets = np.frombuffer(
            raw, "i1", count * v * 3, start + 6 * extra + 6 * n
        ).astype("<i2")
        offsets[wide] = large
        for center, d in data:
            c = np.array(center, dtype="<f4")
            near = ((feat - c) ** 2).sum(axis=1)
            if min(near) < 1e-10:
                continue
            feat = np.vstack((feat, c))
            offsets = np.concatenate((offsets, np.array(d, dtype="<i2")))
        wide = np.where(abs(offsets) > 127)[0].astype("<u4")
        binary = (
            struct.pack("<4I", len(feat), n, v, len(wide))
            + feat.tobytes()
            + wide.tobytes()
            + offsets[wide].tobytes()
            + inset
            + offsets.astype("i1").tobytes()
        )
        print(sex, count, len(feat), flush=True)
        (Path(os.environ["OUT"]) / src.name).write_bytes(
            gzip.compress(binary, compresslevel=6, mtime=0)
        )
