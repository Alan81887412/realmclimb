from probe import *
import json, base64

with sync_playwright() as p:
    sex = sys.argv[1]
    b, a = launch(p, "hero")
    a.evaluate(
        "params=>window.params=params",
        dict(sex=sex, hair=int(sys.argv[2]) if len(sys.argv) > 2 else 0),
    )
    data = go(a, Path("hero.js").read_text())
    print(len(data), sorted(data, key=lambda x: x[2])[:4])
    (D / (sex + ("-201" if len(sys.argv) > 2 else "") + ".json")).write_text(
        json.dumps(data)
    )
    b.close()
