"""特別核對冠編長髮最遠離身畫面。"""

from probe import *
import base64, json

with sync_playwright() as p:
    row = max(json.loads((D / "f-201.json").read_text()), key=lambda row: row[7])
    b, a = launch(p, "hero", "extreme")
    a.evaluate(
        "params=>window.params=params",
        dict(sex="f", hair=10, shots=[[row[0], row[1], row[8]]]),
    )
    data = go(a, Path("hero.js").read_text())
    (D / "crown.jpg").write_bytes(base64.b64decode(data[0][-1].split(",")[1]))
    b.close()
