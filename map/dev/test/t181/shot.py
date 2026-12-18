from probe import *
import base64, json


def rank(suffix, metric):
    rows = []
    for sex in "mf":
        for r in json.loads((D / (sex + suffix + ".json")).read_text()):
            rows.append([sex, *r])
    return sorted(rows, key=lambda r: r[3] if metric == "in" else -r[8])[:10]


with sync_playwright() as p:
    suffix = sys.argv[1] if len(sys.argv) > 1 else ""
    for sex in "mf":
        shots = []
        for metric in ("in", "out"):
            for k, row in enumerate(rank(suffix, metric)):
                if row[0] == sex:
                    shots.append(
                        [
                            *row[1:3],
                            row[5 if metric == "in" else 9],
                            metric + str(k + 1),
                        ]
                    )
        if not shots:
            continue
        for compare in (["before", "after"] if suffix else ["after"]):
            b, a = launch(p, "hero", "extreme")
            if compare == "before":
                import subprocess

                data = subprocess.check_output(
                    ["git", "show", "722633b:map/m/wolf_" + sex + ".dat"], cwd=M
                )
                a.route(
                    "**/m/wolf_*.dat*",
                    lambda r: r.fulfill(
                        body=data, content_type="application/octet-stream"
                    ),
                )
            a.evaluate(
                "params=>window.params=params",
                dict(sex=sex, hair=8 if sex == "f" else 0, shots=shots),
            )
            data = go(a, Path("hero.js").read_text())
            for name, j, img in data:
                for n, t, _, key in shots:
                    if (name, j) == (n, t):
                        (
                            D / f'{"paired" if suffix else "final"}-{key}-{compare}.jpg'
                        ).write_bytes(base64.b64decode(img.split(",")[1]))
            b.close()
