import json,numpy as np
d=json.load(open('/home/claude/map/v6/g/hero.json'));N=d['nodes'];par={}
for i,n in enumerate(N):
    for c in n.get('children',[]):par[c]=i
def mat(n):
    t=np.array(n.get('translation',[0,0,0]),float);x,y,z,w=n.get('rotation',[0,0,0,1]);s=np.array(n.get('scale',[1,1,1]),float)
    R=np.array([[1-2*(y*y+z*z),2*(x*y-z*w),2*(x*z+y*w)],[2*(x*y+z*w),1-2*(x*x+z*z),2*(y*z-x*w)],[2*(x*z-y*w),2*(y*z+x*w),1-2*(x*x+y*y)]])
    M=np.eye(4);M[:3,:3]=R*s;M[:3,3]=t;return M
def W(i):
    M=mat(N[i])
    while i in par:i=par[i];M=mat(N[i])@M
    return M
def m2q(M):
    R=M[:3,:3]/np.linalg.norm(M[:3,:3],axis=0);t=np.trace(R)
    if t>0:s=np.sqrt(t+1)*2;return [(R[2,1]-R[1,2])/s,(R[0,2]-R[2,0])/s,(R[1,0]-R[0,1])/s,.25*s]
    i=np.argmax(np.diag(R))
    if i==0:s=np.sqrt(1+R[0,0]-R[1,1]-R[2,2])*2;return [.25*s,(R[0,1]+R[1,0])/s,(R[0,2]+R[2,0])/s,(R[2,1]-R[1,2])/s]
    if i==1:s=np.sqrt(1+R[1,1]-R[0,0]-R[2,2])*2;return [(R[0,1]+R[1,0])/s,.25*s,(R[1,2]+R[2,1])/s,(R[0,2]-R[2,0])/s]
    s=np.sqrt(1+R[2,2]-R[0,0]-R[1,1])*2;return [(R[0,2]+R[2,0])/s,(R[1,2]+R[2,1])/s,.25*s,(R[1,0]-R[0,1])/s]
out={}
for i,n in enumerate(N):
    nm=(n.get('name') or '').replace(':','')
    if nm:M=W(i);out[nm]={'q':[float(v) for v in m2q(M)],'p':[float(v) for v in M[:3,3]],'par':(N[par[i]].get('name') or '').replace(':','') if i in par else None,'M':M.tolist()}
json.dump(out,open('hero_rest.json','w'))
for k in ['mixamorigHips','mixamorigHead','mixamorigRightHand','mixamorigLeftFoot']:print(k,np.round(out[k]['p'],3),out[k]['par'])
