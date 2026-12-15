"""從地圖創角包擷取靜態外觀演算法。更新 cc.js 後重跑，無需把編輯器載入每個角色。"""

from pathlib import Path

root = Path(__file__).resolve().parents[3]
lines = (root / "cc/cc.js").read_text().splitlines()


def take(first, last=None):
    return "\n".join(lines[first - 1 : last or first]) + "\n"


# 創角包本身是生成檔。行區段移動時先核對再更新。
for n, token in {
    12: "const DEF=",
    27: "const HAIRS=",
    57: "const drawPlain=",
    74: "const loadGLB=",
    84: "async function prepare",
    155: "const skinIdx",
    184: "headBind=",
    211: "const al=",
    222: "scalpWeights",
    307: "function hairDepth",
    323: "function hairDet",
    358: "async function setHair",
    424: "function earAux",
    433: "function defNormals",
    440: "function deform",
    442: "D.tuckSrc",
    470: "computeBoundingSphere",
}.items():
    if token not in take(n):
        raise ValueError(f"請核對 cc.js 第 {n} 行的 {token}")

s = (
    """// 由 dev/test/mp/avatar_parts.py 從 cc/cc.js 產生。請勿直接修改。
// 只保留底模分析、五官彩繪、形變和髮色，沒有編輯器、事件、儲存或動畫迴圈。
export function avatarParts(THREE, CCX){
let S;
"""
    + take(4, 12)
    + take(27).split(";window.HAIRS")[0]
    + ";\n"
    + take(18).split(",locked=")[0]
    + ";\n"
    + take(19, 22)
    + take(28, 57)
)
s += take(72, 74).replace(
    "f.slice(0,f.lastIndexOf('/')+1),ok,no",
    """f.slice(0,f.lastIndexOf('/')+1),gl=>{release();ok(gl)},e=>{release();no(e)}""",
).replace(
    "loader.parse",
    """const release=()=>{for(const b of j.buffers||[])if(b.uri?.startsWith('blob:'))URL.revokeObjectURL(b.uri)};loader.parse""",
) + take(
    76
)
# 每個性別只分析一次。貼圖與清除五官底色的取樣半徑一起縮半。
s += (
    take(84, 155)
    .replace("TW=img.width,TH=img.height", "TW=1024,TH=1024")
    .replace("drawImage(img,0,0)", "drawImage(img,0,0,TW,TH)")
    .replace("const R=24,Sm", "const R=12,Sm")
    + take(169)
    + take(184)
)
s += (
    """return {root,sk,H,bindMW,headBind,defData,
 scalp:{T:Int32Array.from(hT),P:Float32Array.from(hP),N:Float32Array.from(hN)},
 face:{T:Int32Array.from(fT),X:Float32Array.from(fX),Y:Float32Array.from(fY),base:px,
 skinIdx:Int32Array.from(skinIdx),skinW:Float32Array.from(skinW),ref,TW,TH,cx:cx2}}
}
function paint(C){const F=C.face,H=C.H,r=H.r;
"""
    + take(190, 192)
    + take(194, 211)
    + """F.cx.putImageData(out,0,0);return F.cx.canvas}
"""
)
s += take(220, 290).replace(
    "window.__scT=TT.map((t,i)=>i?Math.round(t-TT[i-1]):NC);", ""
) + take(307, 357).replace("(isPrem()||VIVALL)?1:0", "h.userData.vivid?1:0")
# 失敗的圖不能留在快取裡，否則遠端重試仍會一直得到空貼圖。
s = s.replace(
    "()=>ok(null)));return detCache[id]",
    "()=>{delete detCache[id];ok(null)}));return detCache[id]",
)
# 保留收耳和臉部形變，捨去本機編輯器的貼圖操作和已停用的胸臀滑桿。
s += (
    take(424, 429)
    .replace(";window.__earHide=ax.hide.length", "")
    .replace(";window.__earHide=0", "")
    + "}\n"
    + take(433, 438)
    + take(440)
    + take(442, 443)
    + take(447, 454)
    + take(465, 470)
)
s += """return {DEF,SS,loader,earAux,prepare,loadFace,loadGLB,paint,deform,hairDet,scalpWeights,hairStrand,hairDepth,
 gradCoord,hairTint,hairShade,HRF,HNS,HEADK,RF,
 select(look){S=look;fixFace();return hairE(S.hair)[0]},
 vivid:()=>isPrem()||VIVALL,skin:()=>hexRGB(SKIN[S.skin])}
}
"""
(root / "mp/avatar_parts.mjs").write_text(s)
