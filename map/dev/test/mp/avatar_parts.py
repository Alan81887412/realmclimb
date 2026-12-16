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
# 遠端玩家在移動中加入。只在多人版切分 CPU 工作，原創角包保持同步。
# 每個選取點都要求精確符合，避免原檔換行或修改迴圈後靜默失效。
def patch(old, new):
    global s
    if old not in s:
        raise ValueError("找不到遠端外觀分段點 " + old)
    s = s.replace(old, new)


patch("function hairDepth(C,geo){", "async function hairDepth(C,geo){let deadline=performance.now()+5;")
patch("function paint(C)", "async function paint(C)")
patch("function scalpWeights(C,geo)", "async function scalpWeights(C,geo)")
patch("const morph=(src", "const morph=async(src")
patch("=morph(", "=await morph(")
patch("(morph(", "(await morph(")
# 權重只在 [0,1] 裡取最小或最大值，已達極值就不需搜尋剩下的鄰格。
patch("if(isMax?v>m:v<m)m=v", "if(isMax?v>m:v<m)m=v;if(m===(isMax?1:0))break")
patch("async function prepare(sex)", """// 每段至多約 5 ms，交還事件迴圈處理鍵盤、觸控和畫面。只用於外觀建置。
const pause=()=>globalThis.scheduler?.yield?.()??new Promise(ok=>setTimeout(ok,0))
async function prepare(sex)""")
for start in ("const root=gl.scene;let sk;", "const F=C.face,H=C.H,r=H.r;", "const Pa=geo.attributes.position,Ia=geo.index.array,mw=C.bindMW"):
    patch(start, "let deadline=performance.now()+5;" + start)
def cut(anchor, i, mask):
    loop, body = anchor.split("{", 1)
    patch(anchor, loop + "{" + f"if(!({i}&{mask})&&performance.now()>=deadline){{await pause();deadline=performance.now()+5}}" + body)

cut("for(let i=0;i<N;i++){v.fromBufferAttribute(P,i)", "i", 2047)
cut("for(let i=0;i<N;i++){const isH=", "i", 2047)
# UV 三角形涵蓋的像素差異很大，縮短再次檢查時鐘的間隔。
cut("for(let t=0;t<I.length;t+=3){", "t", 63)
patch("for(let y=1;y<TH-1;y++)for(let x=1;x<TW-1;x++){", "for(let y=1;y<TH-1;y++){if(!(y&15)&&performance.now()>=deadline){await pause();deadline=performance.now()+5}for(let x=1;x<TW-1;x++){")
patch("// 臉部清理：", "}\n // 臉部清理：")
# 來源為 8 位元顏色。用直方圖取與排序相同的上中位數，避免三次大陣列排序。
patch("const med=a=>{a.sort((x,y)=>x-y);return a[a.length>>1]};",
      """await pause()
 const med=a=>{
  const bins=new Uint32Array(256)
  for(let i=0;i<a.length;i++)bins[a[i]]++
  let k=a.length>>1
  for(let i=0;i<256;i++)if((k-=bins[i])<0)return i
 };""")
cut("for(let n=0;n<fT.length;n+=3){", "n", 4095)
cut("for(let n=0;n<fT.length;n++){", "n", 2047)
cut("for(let y=0;y<TH;y++){", "y", 15)
cut("for(let i=0;i<TW*TH;i++){", "i", 8191)
cut("for(let n=0;n<F.skinIdx.length;n++){", "n", 8191)
cut("for(let n=0;n<F.T.length;n++){", "n", 2047)
cut("for(let q=0;q<Sc.T.length;q++){", "q", 2047)
cut("for(let i=0;i<n;i++){v.set(Pa.getX(i),Pa.getY(i),Pa.getZ(i)).applyMatrix4(mw);const cx=", "i", 127)
cut("for(let q=0;q<n;q++){", "q", 2047)
cut("for(let i=0;i<NC;i++){", "i", 63)
cut("for(let t=0;t<Ia.length;t+=3){", "t", 4095)
patch("for(const[k,a]of g)hg.set(k,Float32Array.from(a.flatMap(j=>[pts[j],pts[j+1],pts[j+2]])));",
      "for(const[k,a]of g){const buf=new Float32Array(3*a.length);let i=0;for(const j of a){buf[i++]=pts[j];buf[i++]=pts[j+1];buf[i++]=pts[j+2]}hg.set(k,buf)}")
(root / "mp/avatar_parts.mjs").write_text(s)
