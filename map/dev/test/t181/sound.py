from probe import *
import json

with sync_playwright() as p:
    b, a = launch(p, "sound")
    print(go(a, Path("sound.js").read_text()), flush=True)
    full = sys.argv[1] == "events"
    a.evaluate("flag=>window.full181=flag", full)
    a.evaluate("tests()")
    for j in range(0 if full else 3):
        h = a.context.new_page()
        h.bring_to_front()
        a.wait_for_timeout(200)
        a.evaluate("suspend181()")
        a.wait_for_timeout(1150)
        print("hidden", a.evaluate("[document.hidden,state181()]"), flush=True)
        a.bring_to_front()
        a.wait_for_timeout(600)
        h.close()
    data = a.evaluate("logs")
    (D / (sys.argv[1] + ".json")).write_text(json.dumps(data, indent=1))
    print(
        [
            (
                r["name"],
                r.get("trigger"),
                [round(s.get("pcm", -1)) for s in r["sources"]],
            )
            for r in data
        ]
    )
    b.close()
