# 低模 UV 點陣化：每個貼圖像素 → 3D 位置、面法線（給局部改色用）
import numpy as np
def texmap(PL,UL,IL,R):
    pos=np.zeros((R,R,3),np.float32); nrm=np.zeros((R,R,3),np.float32); mask=np.zeros((R,R),bool)
    uvp=UL*R
    for t in IL:
        a,b,c=uvp[t]; x0=int(max(0,np.floor(min(a[0],b[0],c[0])))); x1=int(min(R-1,np.ceil(max(a[0],b[0],c[0]))))
        y0=int(max(0,np.floor(min(a[1],b[1],c[1])))); y1=int(min(R-1,np.ceil(max(a[1],b[1],c[1]))))
        if x1<x0 or y1<y0: continue
        xs,ys=np.meshgrid(np.arange(x0,x1+1)+0.5,np.arange(y0,y1+1)+0.5)
        v0=b-a; v1=c-a; d=v0[0]*v1[1]-v1[0]*v0[1]
        if abs(d)<1e-12: continue
        px=xs-a[0]; py=ys-a[1]; l1=(px*v1[1]-v1[0]*py)/d; l2=(v0[0]*py-px*v0[1])/d; l0=1-l1-l2
        ins=(l0>=-0.01)&(l1>=-0.01)&(l2>=-0.01)
        if not ins.any(): continue
        q=(l0[...,None]*PL[t[0]]+l1[...,None]*PL[t[1]]+l2[...,None]*PL[t[2]])
        fnv=np.cross(PL[t[1]]-PL[t[0]],PL[t[2]]-PL[t[0]]); fnv/=np.linalg.norm(fnv)+1e-12
        yy=ys[ins].astype(int); xx=xs[ins].astype(int)
        pos[yy,xx]=q[ins]; nrm[yy,xx]=fnv; mask[yy,xx]=True
    return pos,nrm,mask
