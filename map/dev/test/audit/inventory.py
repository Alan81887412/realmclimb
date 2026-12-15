"""沿用六站巡檢的 r128 正規化座標與分層解包，改為全圖取樣。"""

import base64
import numpy as np
import sweep


def scene(page):
    # 每一筆對應一個放置點。中景版本固定，不讓鏡頭把相鄰兩階重複送進檢查。
    js = sweep.INVENTORY
    for src, dst in [
        ("if (!near(x, y)) return", 'if (!o.visible && table==="程式幾何") return'),
        (
            "id: g.id,",
            'id:g.id, worldTex:o.material.customProgramCacheKey().startsWith("tri"), mat:o.material.id, side:o.material.side,lod,root:root??-items.length-1,',
        ),
        (
            "for (const f of v.FOOT) {",
            "let root=null,lod=null;for (const f of v.FOOT) {root=f.root.id;const lev=f.root.children[0].levels;lod=lev?[lev[1].distance,lev[2]?.distance??1e5,f.base]:null;",
        ),
        (
            "for (const { tpl, list } of window.batches) {",
            "root=lod=null;for (const { tpl, list } of window.batches) {",
        ),
        ("const M = new T.Matrix4()", "root=-(items.length+1);const M = new T.Matrix4()"),
        ("const o = w.ims[1]", "root=null;lod=[35,110];const o = w.ims[1]"),
        ("if (!o.userData.pile) return", "root=lod=null;if (!o.userData.pile) return"),
        (
            "function encode(ar)",
            """for(const [o,m] of window.auditSC){
        if(o.visible) mesh(o.geometry.type,600+m.elements[12],550-m.elements[14],o,m,'程式幾何')
        }
        __dbg.scene.traverse(o=>{
          if(!o.userData.auditRock)return
          for(let j=0;j<o.count;j++){
            const m=new T.Matrix4()
            o.getMatrixAt(j,m)
            mesh('rock',600+m.elements[12],550-m.elements[14],o,m,'buildRocks')
          }
        })
        function encode(ar)""",
        ),
    ]:
        if js.count(src) != 1:
            raise RuntimeError("sweep.INVENTORY 接點已變更 " + src)
        js = js.replace(src, dst)
    data = page.evaluate(js, [])
    print("靜態網格", len(data["items"]), "幾何", len(data["ids"]), flush=True)
    geo = {}
    for k in data["ids"]:
        pos, _, idx = page.evaluate("id=>geometryData(id)", k)
        p = np.frombuffer(base64.b64decode(pos), "<f4").reshape(-1, 3)
        ix = np.arange(len(p)) if not idx else np.frombuffer(base64.b64decode(idx), "<u4")
        geo[k] = p, ix.reshape(-1, 3)
    for obj in data["items"]:
        p, ix = geo[obj["id"]]
        m = np.array(obj["m"]).reshape(4, 4).T
        world = (p @ m[:3, :3].T + m[:3, 3] - data["origin"])[:, [0, 2, 1]] * [1, -1, 1]
        obj.update(p=world, ix=ix, lo=world.min(0), hi=world.max(0))
    required = {"DK1", "BR1", "TW1", "WL1", "PL1", "SG1", "LP1", "ST1", "HS1", "rock"}
    missing = required - {o["key"] for o in data["items"]}
    if missing:
        raise RuntimeError("缺少靜態模型 " + str(missing))
    return data["items"]
