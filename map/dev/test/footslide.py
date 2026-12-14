# 腳滑量：腳趾骨離地面 < 10 cm 視為踩地，連續兩格都踩地時的水平移動加總
import json,sys,math
F=json.load(open(sys.argv[1]));segs=json.loads(sys.argv[2]) if len(sys.argv)>2 else {'all':[0,len(F)]}
TH=float(sys.argv[3]) if len(sys.argv)>3 else .10
for name,(a,b) in segs.items():
  out=[]
  for k in range(2):
    tot=0;n=0;mn=9
    for i in range(a+1,b):
      p,q=F[i-1][k],F[i][k];mn=min(mn,q[1]-q[3])
      if p[1]-p[3]<TH and q[1]-q[3]<TH:tot+=math.hypot(q[0]-p[0],q[2]-p[2]);n+=1
    out.append('%s 踩地 %d 格 滑 %.1f cm（離地最低 %.1f cm）'%('左右'[k],n,tot*100,mn*100))
  r0,r1=F[a][2],F[b-1][2];print(name,'|',' / '.join(out),'| 角色位移 %.2f m'%math.hypot(r1[0]-r0[0],r1[2]-r0[2]))
