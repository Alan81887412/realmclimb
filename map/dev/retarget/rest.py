import json,sys
import numpy as np
def qmul(a,b):
    x1,y1,z1,w1=a;x2,y2,z2,w2=b
    return np.array([w1*x2+x1*w2+y1*z2-z1*y2,w1*y2-x1*z2+y1*w2+z1*x2,w1*z2+x1*y2-y1*x2+z1*w2,w1*w2-x1*x2-y1*y2-z1*z2])
def qinv(q):return np.array([-q[0],-q[1],-q[2],q[3]])
def world(f):
    d=json.load(open(f));N=d['nodes'];par={}
    for i,n in enumerate(N):
        for c in n.get('children',[]):par[c]=i
    W={}
    def w(i):
        if i in W:return W[i]
        q=np.array(N[i].get('rotation',[0,0,0,1]),float)
        W[i]=qmul(w(par[i]),q) if i in par else q
        return W[i]
    out={}
    for i,n in enumerate(N):
        if n.get('name'):out[n['name']]=(w(i),N[par[i]]['name'] if i in par else None)
    return out
if __name__=='__main__':
    A=world('/home/claude/map/v6/g/hero.json');B=world('/home/claude/map/v6/cc/base_m.json');C=world('/home/claude/map/v6/cc/base_f.json')
    for k in A:
        if k in B:
            c=qmul(qinv(A[k][0]),B[k][0]);ang=2*np.degrees(np.arccos(min(1,abs(c[3]))))
            c2=qmul(qinv(A[k][0]),C[k][0]) if k in C else c;ang2=2*np.degrees(np.arccos(min(1,abs(c2[3]))))
            print(f'{k:35s} {A[k][1]!s:28s} m{ang:6.1f} f{ang2:6.1f}')
