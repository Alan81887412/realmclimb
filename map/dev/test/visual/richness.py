"""第一幕固定鏡位豐富度巡檢。用法見 map/dev/docs/richness_1215.md。"""

import argparse, csv, base64, json, os, sys, threading
from functools import partial
from http.server import ThreadingHTTPServer
from pathlib import Path
from shutil import which
import numpy as np
from playwright.sync_api import sync_playwright

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / "smoke"))
from smoke import ROOT, Local, scripts
import sweep

# 固定沿途補點取 T28 低潮軌跡，避免每次受生物移動影響。座標不隨佈景改動。
EXTRA = [
    ("城鎮", "西門內街", 524, 243),
    ("城鎮", "郵管站西側", 581.4, 229),
    ("城鎮", "西市路口", 542, 228),
    ("草原", "梅朵原南", 382, 214),
    ("草原", "梅朵原中", 346, 178),
    ("草原", "巢丘前", 310, 142),
    ("河岸", "西河灘", 436, 269),
    ("草原", "城西南坡", 467, 304),
    ("草原", "南牆外", 507, 325),
    ("草原", "薩洛坡西", 553, 340),
    ("草原", "燈線起坡", 595, 362),
    ("河岸", "退潮路下水坡", 639, 383),
    ("河岸", "河中泳段", 674, 385),
    ("河岸", "北返河灣", 685, 308),
    ("河岸", "東橋南", 638, 271),
    ("河岸", "碼頭岸側", 626, 234),
]


def instrument():
    html = (ROOT / "map/index.html").read_text()
    for before, after in [
        ("function toPhong(root,n){", "function toPhong(root,n){root.userData.asset=n;"),
        ("FOOT.push({X:o.X", "FOOT.push({asset:tpl.userData.asset,X:o.X"),
        ("NPCMIX.push(m);", "m.key=n;m.label=t;NPCMIX.push(m);"),
        ("BRM.push({segs,ims,last:null})", 'BRM.push({key:"DK1",segs,ims,last:null})'),
        (
            "L.forEach(([x,y,t],i)=>im.setMatrixAt",
            "im.userData.pile=1;L.forEach(([x,y,t],i)=>im.setMatrixAt",
        ),
        (
            "const im=new THREE.InstancedMesh(g,me.material,c.length);",
            "const im=new THREE.InstancedMesh(g,me.material,c.length);im.userData.style=tpl.userData.asset;",
        ),
        (
            "const im=new THREE.InstancedMesh(geos[gi],mat,l.length);",
            'const im=new THREE.InstancedMesh(geos[gi],mat,l.length);im.userData.style="散石";',
        ),
        ("PLANTS.meshes.push(im);", "im.userData.style=t;PLANTS.meshes.push(im);"),
        (
            "window.__v6={",
            """window.routeData={NPCS,PH,DKSEG,BRM,MAIN,MAINN,SIG,LAMPS,TSEG,E,sky,grass,terrain,waterMat,S1T,treeNear,treeFar,
    spawn:[P.X,P.Y],reset:()=>{camEff=cam.dist},warm:()=>updLazy(1),wall:()=>wallLOD(true)};
    window.__v6={""",
        ),
    ]:
        if html.count(before) != 1:
            raise ValueError("接點已變更 " + before)
        html = html.replace(before, after)
    return html


def setup(browser, url):
    page = browser.new_page(viewport={"width": 640, "height": 360})
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on(
        "console",
        lambda m: (
            errors.append(m.text[:400]) if m.type == "error" or m.text.startswith("near fail") else None
        ),
    )
    files = scripts()
    for src in files:
        page.route(
            src, lambda r: r.fulfill(path=files[r.request.url], content_type="application/javascript")
        )
    page.route("https://fonts.googleapis.com/**", lambda r: r.fulfill(body="", content_type="text/css"))
    html = instrument()
    page.route(url, lambda r: r.fulfill(body=html, content_type="text/html; charset=utf-8"))
    page.goto(url, wait_until="domcontentloaded", timeout=120000)
    page.wait_for_function(
        """()=>{const d=window.__dbg;if(!d)return false;d.manual(true)
    return d.heroActs?.Idle && d.creaturesReady && d.sceneryReady && window.__act1 && __v6.FOOT.some(f=>f.asset==='ST1') && __v6.WALLM && __v6.TOWERM && d.s1M.oak?.c && d.s1M.fir?.c && d.cvM.sb && __v6.NPCMIX.length===routeData.NPCS.length}""",
        polling=200,
        timeout=180000,
    )
    page.evaluate(
        """async()=>{if(await __dbg.lookSet('C')!=='C')throw Error('需要方案 C');__dbg.setTide('low',true)}"""
    )
    init = sweep.INIT.replace("a.DKSEG.forEach", "a.DKSEG.slice(0,2).forEach").replace(
        "for (const [n, x, y, rot, label] of a.NPCS) add(label, x, y)",
        "for(const [,name,x,y] of " + json.dumps(EXTRA) + ")add(name,x,y);",
    )
    data = page.evaluate(init)
    page.evaluate((HERE / "richness.js").read_text())
    return page, data, errors


def measure(row):
    w, h = row.pop("W"), row.pop("H")
    a = np.frombuffer(base64.b64decode(row.pop("mask")), dtype=np.uint8).reshape(h, w, 4)[::-1]
    ids, mid, solid = a[:, :, 0], a[:, :, 1], a[:, :, 2]
    names = row.pop("keys")
    if ids.max() >= len(names) or solid.mean() < 5:
        raise ValueError("無效識別圖")
    count = np.bincount(ids[mid == 255], minlength=len(names))
    count[0] = 0
    hist = {names[i]: int(count[i]) for i in count.argsort()[::-1] if count[i]}
    top = np.where(solid.any(0), solid.argmax(0), h)
    row.update(
        cover=100 * count.sum() / (w * h),
        kinds=int((count >= 16).sum()),
        share=100 * int(count.max()) / int(count.sum()) if count.sum() else None,
        hist=hist,
        sky=100 * float(np.std(top)) / h,
        open=100 * float((top > 0).mean()),
    )
    return row


def capture(out, before, limit):
    with ThreadingHTTPServer(
        ("127.0.0.1", 0), partial(Local, directory=str(ROOT))
    ) as server, sync_playwright() as pw:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        args = ["--enable-unsafe-swiftshader"]
        env = os.environ.copy()
        if os.getenv("AUDIT_MESA"):
            env.update(EGL_PLATFORM="surfaceless", LIBGL_ALWAYS_SOFTWARE="1")
            args = [
                "--use-gl=angle",
                "--use-angle=gl-egl",
                "--ignore-gpu-blocklist",
                "--disable-software-rasterizer",
                "--enable-gpu",
            ]
        browser = pw.chromium.launch(
            executable_path=os.getenv("CHROMIUM") or which("chromium"), args=args, env=env
        )
        page, data, errors = setup(
            browser, f"http://127.0.0.1:{server.server_port}/map/index.html?go&q=low"
        )
        print(data, flush=True)
        if len(data["sites"]) != 14 + len(EXTRA) or "第一盞燈" not in data["sites"][13]["name"]:
            raise ValueError("站點異動，請核對分區")
        zones = "草原 城鎮 城鎮 城鎮 河岸 河岸 草原 草原 草原 草原 河岸 草原 河岸 河岸".split() + [
            q[0] for q in EXTRA
        ]
        rows = []
        for i, s in enumerate(data["sites"][:limit]):
            page.evaluate("i=>rich.move(i)", i)
            page.wait_for_function(
                "()=>__gate().LN===0 && Object.values(__v6.LAZY).every(x=>x.st!==1)",
                polling=100,
                timeout=120000,
            )
            for j in range(8):
                shot = f"{i:02}_{j*45:03}.jpg"
                previous = before.get(shot)
                row = page.evaluate("args=>rich.take(args)", [j, previous and previous["pose"]])
                if errors:
                    raise RuntimeError(errors[:3])
                (out / shot).write_bytes(base64.b64decode(row.pop("jpg")))
                row.update(**s, zone=zones[i], site=i, yaw=j * 45, shot=shot)
                rows.append(measure(row))
                print(
                    shot,
                    s["name"],
                    round(row["cover"], 2),
                    list(row["hist"].items())[:4],
                    round(row["sky"], 2),
                    flush=True,
                )
            (out / "measures.json").write_text(json.dumps(rows, ensure_ascii=False))
        browser.close()
        server.shutdown()


METRICS = ("cover", "kinds", "share", "sky")


def med(rows, key):
    vals = [v[key] for v in rows if v[key] is not None]
    return float(np.median(vals)) if vals else None


def num(value):
    return "—" if value is None else f"{value:.2f}"


def stations(rows):
    result = []
    for i in sorted({r["site"] for r in rows}):
        group = [r for r in rows if r["site"] == i]
        if sorted(v["yaw"] for v in group) != list(range(0, 360, 45)):
            raise ValueError(f"第 {i} 站不是完整八向")
        lowest = sorted(group, key=lambda v: (v["cover"], v["kinds"], v["sky"]))
        result.append(
            dict(
                site=i,
                name=group[0]["name"],
                zone=group[0]["zone"],
                xy=group[0]["player"][:2],
                views=lowest,
                **{k: med(group, k) for k in METRICS},
            )
        )
    return result


def ranking(rows, base):
    lines = []

    def link(r):
        return f"[{r['yaw']}° · {num(r['cover'])}%]({base}{r['shot']})"

    for zone in ("城鎮", "草原", "河岸"):
        items = sorted(
            (q for q in stations(rows) if q["zone"] == zone), key=lambda q: (q["cover"], q["kinds"])
        )
        if not items:
            continue
        lines += [
            "",
            f"### {zone}",
            "",
            "|順位|站點與實際 X, Y|覆蓋 %|款數|最大宗 %|起伏 %|最低方向|次低方向|",
            "|---:|---|---:|---:|---:|---:|---|---|",
        ]
        for n, q in enumerate(items, 1):
            xy = ", ".join(f"{x:.1f}" for x in q["xy"])
            metrics = "|".join(num(q[k]) for k in METRICS)
            links = "|".join(link(r) for r in q["views"][:2])
            lines.append(f"|{n}|{q['site']:02} {q['name']}（{xy}）|{metrics}|{links}|")
    return "\n".join(lines) + "\n"


def compare(rows, before, out):
    diffs = []
    for row in rows:
        old = before.get(row["shot"])
        ok = (
            old
            and old["name"] == row["name"]
            and np.allclose(row["pose"], old["pose"], atol=1e-5, rtol=0)
        )
        rec = dict(
            shot=row["shot"],
            name=row["name"],
            zone=row["zone"],
            yaw=row["yaw"],
            status="同機位" if ok else "基準缺失或機位改變",
        )
        for k in METRICS:
            a, b = old and old[k], row[k]
            rec[k + "_before"] = a
            rec[k + "_after"] = b
            rec[k + "_delta"] = b - a if ok and a is not None and b is not None else None
        diffs.append(rec)
    with (out / "changes.csv").open("w", newline="", encoding="utf-8-sig") as f:
        w = csv.DictWriter(f, fieldnames=list(diffs[0]))
        w.writeheader()
        w.writerows(diffs)
    print("前後對照", sum(v["status"] == "同機位" for v in diffs), "/", len(rows), "個同機位")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("out", type=Path, help="每輪獨立輸出目錄")
    parser.add_argument("--before", type=Path, help="基準 measures.json")
    parser.add_argument("--report-only", action="store_true", help="不開瀏覽器，重建排名與差值")
    parser.add_argument("--base", default="", help="截圖連結前綴，含尾斜線")
    parser.add_argument("--limit", type=int, help="只跑前幾站，方便檢查接線")
    args = parser.parse_args()
    out = args.out
    out.mkdir(parents=True, exist_ok=True)
    path = out / "measures.json"
    if args.before and args.before.resolve() == path.resolve():
        parser.error("請把新一輪存到不同目錄")
    if args.limit is not None and not 1 <= args.limit <= 14 + len(EXTRA):
        parser.error("站數超出範圍")
    before = {v["shot"]: v for v in json.loads(args.before.read_text())} if args.before else {}
    if not args.report_only:
        if path.exists():
            parser.error("目錄已有資料，請換目錄或使用 --report-only")
        capture(out, before, args.limit)
    rows = json.loads(path.read_text())
    if len(rows) != 8 * (args.limit or 14 + len(EXTRA)):
        raise ValueError("本輪尚未量完或 --limit 不一致")
    report = ranking(rows, args.base)
    (out / "ranking.md").write_text(report)
    lines = [
        "# 第一幕逐視角",
        "",
        "|圖|站點|方向|覆蓋 %|款數|最大宗|占比 %|起伏 %|",
        "|---|---|---:|---:|---:|---|---:|---:|",
    ]
    for r in rows:
        if not (out / r["shot"]).is_file():
            raise FileNotFoundError(r["shot"])
        largest = next(iter(r["hist"]), "—")
        lines.append(
            f"|[{r['shot']}]({args.base}{r['shot']})|{r['name']}|{r['yaw']}°|{num(r['cover'])}|{r['kinds']}|{largest}|{num(r['share'])}|{num(r['sky'])}|"
        )
    (out / "views.md").write_text("\n".join(lines) + "\n")
    if before:
        compare(rows, before, out)


if __name__ == "__main__":
    main()
