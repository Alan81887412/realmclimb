"""複驗 60 Hz 騰空與最差幀。舊資料用 git 原檔，兩次用同一個相機。"""

import sys, subprocess, json, base64
from pathlib import Path

root = Path(__file__).resolve().parent
sys.path.insert(0, str(root.parent / "t181"))
from probe import launch, M, go, sync_playwright

out = M / "dev/docs/t183"
src = (
    (root.parent / "t181/hero.js")
    .read_text()
    .replace("CCH.tick(1 / 30)", "CCH.tick(1 / hz)")
)
with sync_playwright() as pw:
    for label in ("after", "before"):
        for h in ((None,) if "--photo" in sys.argv else (10, 0, None)):
            b, a = launch(pw, "hero", "extreme")
            if label == "before":
                data = subprocess.check_output(
                    ["git", "show", "7c30b4b:map/m/wolf_f.dat"], cwd=M
                )
                a.route(
                    "**/m/wolf_f.dat*",
                    lambda r: r.fulfill(
                        body=data, content_type="application/octet-stream"
                    ),
                )
            opts = dict(
                sex="f",
                hair=h if h is not None else 10,
                subset=[["MH_JUMP_AIR", j] for j in range(30)],
            )
            if h is None:
                opts.update(shots=[["MH_JUMP_AIR", 22, 1142]])
            a.evaluate("params=>window.params=params", opts)
            res = go(
                a,
                src.replace(
                    "camera.position.copy(pos).sub(at).normalize().multiplyScalar(1.02).add(at)",
                    "root.traverse(o=>{if(o.userData.swGen)o.visible=false});if(C.hairObj)C.hairObj.visible=false;camera.position.copy(at).add(new T.Vector3(-.45,.22,-.71))",
                ),
            )
            if h is None:
                (out / f"{label}-detail.jpg").write_bytes(
                    base64.b64decode(res[0][2].split(",")[1])
                )
            else:
                assert len(res) == 27 and min(x[2] for x in res) > -1
                if label == "after":
                    assert max(x[7] for x in res) < 23
                (out / f"{label}-{h}.json").write_text(json.dumps(res))
                print(
                    label,
                    h,
                    len(res),
                    min(x[2] for x in res),
                    max(x[7] for x in res),
                    res[22],
                    flush=True,
                )
            b.close()
