"""T49。沿用 avatar_test.py 的假中繼、環境變數與輸出目錄參數。"""

import base64, json, subprocess, threading, statistics, os
from functools import partial
from http.server import ThreadingHTTPServer
from shutil import which
from playwright.sync_api import sync_playwright
import avatar_test as t


def shot(p, name):
    data = p.evaluate(
        "()=>{show();return __dbg.renderer.domElement.toDataURL('image/jpeg',.95).split(',')[1]}"
    )
    (t.OUT / (name + ".jpg")).write_bytes(base64.b64decode(data))


def measure(p, cdp, n):
    info = p.evaluate("""()=>{
      __dbg.frame(8)
      const draw=show()
      const bytes=peers().reduce((s,r)=>s+r.cc.hairObj.geometry.attributes.color.array.byteLength,0)
      const tris=peers().reduce((s,r)=>s+r.cc.hairObj.geometry.index.count/3,0)
      return {draw,bytes,tris}
    }""")
    info["mem"] = t.memory(cdp)
    info["cpu"] = p.evaluate("""()=>{
      const a=[]
      for(let k=0;k<180;k++){const t=performance.now();__dbg.frame();a.push(performance.now()-t)}
      return a
    }""")
    info["ms"] = [
        p.evaluate(
            "()=>{const t=performance.now();__dbg.frame();show();return performance.now()-t}"
        )
        for _ in range(int(os.getenv("SAMPLES", "5")))
    ]
    print(
        n,
        info["draw"],
        info["mem"],
        info["bytes"],
        info["tris"],
        statistics.median(info["cpu"]),
        info["ms"],
    )
    (t.OUT / f"{n}.json").write_text(json.dumps(info))


def run(p):
    cdp = p.context.new_cdp_session(p)
    requests = []
    p.on(
        "request",
        lambda req: requests.append(req.url) if "/f1/h201_l2.json" in req.url else None,
    )
    t.place(p, 12, False)
    p.evaluate("""()=>{
      window.crowns=()=>peers().filter(r=>r.cc?.hairObj.userData.f1)
      __dbg.cam.pitch=.21
    }""")
    for j, i in enumerate([1, 3, 7, 9]):
        if j in (0, 1):
            measure(p, cdp, j)
        look = json.loads(base64.b64decode(t.look(i)))
        look.update(hair=10, hairColorP=[1, 6, 12, 18][j], face=j)
        code = base64.b64encode(json.dumps(look).encode()).decode()
        t.send(t.bots[i], k=code)
        p.wait_for_function(
            "n=>{__dbg.frame();return crowns().length===n}",
            arg=j + 1,
            timeout=45000,
            polling=100,
        )
    measure(p, cdp, 4)
    shot(p, "group")
    print(p.evaluate("""()=>{
      const a=crowns().map(r=>r.cc.hairObj)
      const count=f=>new Set(a.map(f)).size
      const stat=[count(h=>h.geometry.index),count(h=>h.material.normalMap),count(h=>h.userData.det),
        count(h=>h.userData.f1.chains[0].x),count(h=>h.userData.f1.u.uL.value),count(h=>h.geometry.attributes.color),
        count(h=>h.geometry.attributes.position)]
      if(stat.join()!= '1,1,1,4,4,4,4')throw Error(stat)
      return [stat,a[0].geometry.index.count/3,a[0].userData.det.image.width,a[0].material.normalMap.image.width]
    }"""))
    for j, i in enumerate([1, 3, 7, 9]):
        s = p.evaluate(
            """j=>{
          const x=470+(j-1.5)*1.03,y=250.8,g=__mpHost.walkTop
          return [x,y,g(x,y,g(x,y,-99)+.4),[3.14,2.8,3.7,.5][j],'Idle',0,1,0,0]
        }""",
            j,
        )
        t.send(t.bots[i], s=s)
    p.wait_for_timeout(450)
    p.evaluate("()=>{__dbg.cam.dist=6.2;__dbg.cam.pitch=.13;__dbg.frame(60)}")
    p.evaluate("""()=>{
      window.closeUp=()=>{
        const cam=__mpHost.camera, y=crowns()[1].h
        cam.position.set(-130,y+1.95,302.7)
        cam.lookAt(-130,y+1.04,299.2)
        cam.updateMatrixWorld()
      }
      closeUp()
    }""")
    shot(p, "crown")
    # 四個不同相位的翻滾。驗證著色器地平面轉回世界座標後與各自腳下相符。
    for j, i in enumerate([1, 3, 7, 9]):
        s = p.evaluate(
            "j=>{const r=crowns()[j];return [r.x,r.y,r.h,r.f,'MH_ROLL',.1+j*.09,0,1,1]}",
            j,
        )
        t.send(t.bots[i], s=s)
    p.wait_for_function(
        "()=>{__dbg.frame();return crowns().every(r=>r.cur===r.acts.MH_ROLL && r.cur)}",
        timeout=10000,
    )
    print(
        "地面誤差",
        p.evaluate("""()=>{
      __dbg.frame(18)
      return crowns().map(r=>{
        const c=r.cc,h=c.hairObj,u=h.userData.f1.u.uGp.value
        const g=__mpHost.walkTop(r.x,r.y,r.h+.3)
        const v=new THREE.Vector3(r.g.position.x,g+.012,r.g.position.z).applyMatrix4(h.matrixWorld.clone().invert())
        const err=Math.abs(u.x*v.x+u.y*v.y+u.z*v.z-u.w)
        if(!(err<1e-5))throw Error('地面平面不同步')
        return err
      })
    }"""),
    )
    p.evaluate("closeUp()")
    shot(p, "roll")
    p.evaluate(
        "()=>{window.original=crowns()[3].cc.hairObj.geometry.attributes.position}"
    )
    t.send(t.bots[9], k=t.look(9))
    p.wait_for_function("()=>{__dbg.frame();return crowns().length===3}")
    t.send(t.bots[9], k=code)
    p.wait_for_function("()=>{__dbg.frame();return crowns().length===4}")
    assert p.evaluate("""()=>{
      show()
      return crowns()[3].cc.hairObj.geometry.attributes.position===original
    }""")
    print("冠編長髮模型請求", requests)
    assert len(requests) == 1, requests
    assert not t.errors, t.errors


def main():
    with ThreadingHTTPServer(
        ("127.0.0.1", 0), partial(t.smoke.Local, directory=str(t.smoke.ROOT))
    ) as hs, sync_playwright() as pw:
        threading.Thread(target=hs.serve_forever, daemon=True).start()
        b = pw.chromium.launch(
            executable_path=which("chromium"), args=["--enable-unsafe-swiftshader"]
        )
        p = t.start(b, hs.server_port)
        p.on("pageerror", lambda e: print(e.stack[:600]))
        run(p)
        b.close()


if __name__ == "__main__":
    srv = subprocess.Popen(
        ["node", str(t.HERE / "fake_server.mjs"), str(t.PORT)],
        stdout=open(t.OUT / "server.log", "w"),
    )
    try:
        main()
    finally:
        for bot in t.bots:
            bot.terminate()
        srv.terminate()
