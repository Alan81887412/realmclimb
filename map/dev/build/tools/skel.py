import sys, json, struct, numpy as np
p=sys.argv[1]
f=open(p,'rb'); f.read(12); cl,_=struct.unpack('<II',f.read(8)); j=json.loads(f.read(cl))
N=j['nodes']
def q2m(q):
    x,y,z,w=q
    return np.array([[1-2*(y*y+z*z),2*(x*y-z*w),2*(x*z+y*w)],[2*(x*y+z*w),1-2*(x*x+z*z),2*(y*z-x*w)],[2*(x*z-y*w),2*(y*z+x*w),1-2*(x*x+y*y)]])
def local(n):
    M=np.eye(4)
    if 'matrix' in n: return np.array(n['matrix']).reshape(4,4).T
    R=q2m(n.get('rotation',[0,0,0,1])); S=np.diag(n.get('scale',[1,1,1]))
    M[:3,:3]=R@S; M[:3,3]=n.get('translation',[0,0,0]); return M
par={}
for i,n in enumerate(N):
    for c in n.get('children',[]): par[c]=i
W={}
def world(i):
    if i in W: return W[i]
    m=local(N[i]); 
    if i in par: m=world(par[i])@m
    W[i]=m; return m
def depth(i): return 0 if i not in par else 1+depth(par[i])
roots=[i for i in range(len(N)) if i not in par]
def walk(i):
    w=world(i); pos=w[:3,3]
    print('  '*depth(i)+f"{N[i].get('name')}  pos=({pos[0]:.3f},{pos[1]:.3f},{pos[2]:.3f})")
    for c in N[i].get('children',[]): walk(c)
for r in roots: walk(r)
