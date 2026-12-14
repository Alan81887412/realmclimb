# 用法：python3 -I hair_fit_est.py 高模.glb → 估假人頭：脖子高度、耳朵中心、耳寬（頭部藍點裡 |x| 最大的一圈＝耳朵）
import sys, io; sys.path.insert(0,'/home/claude/tools')
import glbio, numpy as np
from PIL import Image
def est(hi):
    j,acc,img=glbio.load(hi); pr=j['meshes'][0]['primitives'][0]; A=pr['attributes']
    P=acc(A['POSITION']); UV=acc(A['TEXCOORD_0'])
    ci=j['materials'][pr.get('material',0)]['pbrMetallicRoughness']['baseColorTexture']['index']
    tex=np.array(Image.open(io.BytesIO(img(j['textures'][ci]['source'])[0])).convert('RGB')).astype(int); H,W=tex.shape[:2]
    c=tex[np.clip((UV[:,1]%1)*H,0,H-1).astype(int),np.clip((UV[:,0]%1)*W,0,W-1).astype(int)]
    B=P[((c[:,2]-c[:,0])>12)&(c.mean(1)>140)]
    ys=np.linspace(B[:,1].min(),B[:,1].max(),80); w=[]
    for a,b in zip(ys[:-1],ys[1:]):
        s=(B[:,1]>=a)&(B[:,1]<b); w.append(np.ptp(B[s,0]) if s.sum()>20 else np.nan)
    w=np.array(w); mid=(ys[:-1]+ys[1:])/2
    # 脖子＝肩膀以上、寬度最窄的一列（只在下半部找）
    lo=np.nanargmax(w[:40]) ; cand=np.arange(lo,60); neck=mid[cand[np.nanargmin(w[cand])]]
    Hd=B[B[:,1]>neck+0.02]; m=np.percentile(np.abs(Hd[:,0]),99.7); E=Hd[(np.abs(Hd[:,0])>0.92*m)&(np.abs(Hd[:,0])<=m*1.02)]
    return neck, E.mean(0), m, len(E)
if __name__=='__main__':
    for f in sys.argv[1:]:
        n,c,m,k=est(f); print(f.split('/')[-1],'neck %.3f ear center %s halfwidth %.4f n %d'%(n,np.round(c,3),m,k))
