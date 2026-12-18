from probe import *
import json, subprocess

with sync_playwright() as p:
    for sex in sys.argv[1:] or "mf":
        rows = json.loads((D / (sex + "-before.json")).read_text())
        pick = set()
        for r in rows:
            if r[2] < -0.8 or r[7] > 24.5:
                for k in [-1, 1]:
                    pick.add((r[0], 2 * r[1] + k))
        for old in [True, False]:
            b, a = launch(p, "hero", "ultra")
            if old:
                original = subprocess.check_output(
                    ["git", "show", "722633b:map/m/wolf_" + sex + ".dat"], cwd=M
                )
                a.route(
                    "**/m/wolf_*.dat*",
                    lambda r: r.fulfill(
                        body=original, content_type="application/octet-stream"
                    ),
                )
            a.evaluate(
                "params=>window.params=params", dict(sex=sex, hair=0, subset=list(pick))
            )
            data = go(a, Path("hero.js").read_text())
            print(
                sex,
                old,
                len(data),
                min(r[2] for r in data),
                max(r[7] for r in data),
                flush=True,
            )
            (D / (sex + "-half" + ("-before" if old else "") + ".json")).write_text(
                json.dumps(data)
            )
            b.close()
