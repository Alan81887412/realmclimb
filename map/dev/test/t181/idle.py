from probe import *
import base64, json

with sync_playwright() as p:
    b, a = launch(p, "idle")
    rows = go(a, Path("idle.js").read_text())
    for sp, i, angle, img in rows:
        (D / f"{sp}-{i}.jpg").write_bytes(base64.b64decode(img.split(",")[1]))
    (D / "angles.json").write_text(json.dumps([r[:3] for r in rows]))
    print([r[:3] for r in rows])
    b.close()
