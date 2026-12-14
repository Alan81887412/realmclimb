# A18：Meshy 把側面窗的玻璃做成木板、窗櫺做成鐵條 → 在烤好的低模貼圖上，把窗格改成美術圖的藍玻璃、窗櫺改回木色
import sys,io; sys.path.insert(0,'/home/claude/tools'); import glbio, numpy as np, texmap
from PIL import Image
from glb_replace_image import replace_image
SRC='/home/claude/meshy_out/A18_重繪/A18_low_baked.glb'; DST='/home/claude/meshy_out/A18_重繪/A18_low_baked_glass.glb'
j,acc,img=glbio.load(SRC); pr=j['meshes'][0]['primitives'][0]
P=acc(pr['attributes']['POSITION']);U=acc(pr['attributes']['TEXCOORD_0']);I=acc(pr['indices']).reshape(-1,3).astype(np.int64)
tex=np.array(Image.open(io.BytesIO(img(1)[0])).convert('RGB')).astype(float); R=tex.shape[0]
pos,nrm,mask=texmap.texmap(P,U,I,R)
out=tex.copy(); lum=tex.mean(2,keepdims=True)
for sgn in (1,-1):
    x=pos[...,0]*sgn; z=pos[...,2]; y=pos[...,1]
    side=mask&(nrm[...,0]*sgn>0.7)&(x>0.45)
    pane=side&(x<0.5125)&(np.abs(z)<0.15)&(y>-0.58)&(y<-0.3)
    q=pos[pane]; z0,z1=np.percentile(q[:,2],[1,99]); y0,y1=np.percentile(q[:,1],[1,99])
    box=side&(z>=z0)&(z<=z1)&(y>=y0)&(y<=y1)
    cand=box&(x>=0.5125)&(x<0.545)
    # 只有十字窗櫺：找直條的 z、橫條的 y（候選點最集中的位置），條寬 ±0.02；框內斜角不要動
    hz,ez=np.histogram(z[cand],bins=60); zc=(ez[hz.argmax()]+ez[hz.argmax()+1])/2
    hy,ey=np.histogram(y[cand],bins=60); yc=(ey[hy.argmax()]+ey[hy.argmax()+1])/2
    mun=(cand&(np.abs(y-yc)<0.02))|(side&(x>=0.5125)&(x<0.545)&(np.abs(z-zc)<0.02)&(y>=y0)&(y<=y1+0.012))   # 直條往上延伸到拱頂（不超過石框）
    zz=(z-z0)/(z1-z0); yy=(y-y0)/(y1-y0)
    base=np.array([62,84,124.]); hi=np.array([104,128,166.])
    t=np.clip(1-np.abs((zz+yy)-1.05)/0.18,0,1)[...,None]*0.55
    glass=(base*(1-t)+hi*t)*(1+0.15*(lum-lum[pane].mean())/max(lum[pane].mean(),1))
    out[pane]=glass[pane]
    wood=np.array([196,138,82.]); out[mun]=(wood*(0.75+0.25*lum/lum[mun].mean()))[mun]
    print('bar z %.3f y %.3f'%(zc,yc),'side',sgn,'pane',int(pane.sum()),'muntin',int(mun.sum()),'box z %.3f..%.3f y %.3f..%.3f'%(z0,z1,y0,y1))
bb=io.BytesIO(); Image.fromarray(np.clip(out,0,255).astype(np.uint8)).save(bb,'PNG')
replace_image(SRC,DST,1,bb.getvalue()); print('ok',DST)
