"""逐姿勢找出參考姿勢 744 參與插值的幀，重測這些幀與整段騰空。"""

from pathlib import Path
import sys, json

root = Path(__file__).resolve().parent
sys.path.insert(0, str(root.parent / "t181"))
from probe import launch, M, go, sync_playwright

out = M / "dev/docs/t183"
with sync_playwright() as pw:
    for h in (10, 0):
        b, a = launch(pw, "hero", "extreme")

        def instrument(route):
            src = (M / "dev/game/cloak_shapes.mjs").read_text()
            route.fulfill(
                body=src.replace(
                    "    return true",
                    "    window.used=pick.subarray(0,4).includes(744*stride);return true",
                ),
                content_type="text/javascript",
            )

        a.route("**/dev/game/cloak_shapes.mjs*", instrument)
        a.evaluate("params=>window.params=params", dict(sex="f", hair=h))
        src = (
            (root.parent / "t181/hero.js")
            .read_text()
            .replace(
                "    B.calc()",
                """    if (!window.used && name !== 'MH_JUMP_AIR') continue
    B.calc()""",
            )
        )
        data = go(a, src)
        assert any(x[0] == "MH_JUMP_AIR" and x[1] == 11 for x in data)
        assert len(data) == 14 and max(x[7] for x in data) < 23
        assert min(x[2] for x in data) > -1
        (out / f"crown-{h}.json").write_text(json.dumps(data))
        print(
            h,
            len(data),
            min(x[2] for x in data),
            max(x[7] for x in data),
            [x for x in data if x[0] == "MH_JUMP_AIR" and x[1] == 11],
            flush=True,
        )
        b.close()
