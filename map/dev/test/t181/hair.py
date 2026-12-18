from probe import *
import json

with sync_playwright() as p:
    sex = sys.argv[1]
    for q in sys.argv[2:]:
        b, a = launch(p, "hero", q)
        a.on(
            "console", lambda m: print(m.text, flush=True) if "進度" in m.text else None
        )
        a.evaluate("sex=>window.params={sex}", sex)
        s = (
            Path("hero.js").read_text().split("// 髮型量測分流")[0]
            + Path("hair.js").read_text()
        )
        data = go(a, s)
        assert len(data) == 12 and all(r[0] == q for r in data)
        (D / f"{sex}-{q}.json").write_text(json.dumps(data))
        b.close()
