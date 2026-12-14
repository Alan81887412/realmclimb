# 用法：python3 -I hair_ao.py hairNN.json …  → 為每頂頭髮加上「縫隙暗」頂點色（COLOR_0，凹處 0.55～凸處 1），讓髮塊之間有陰影
import sys, json, base64, numpy as np
for p in sys.argv[1:]:
    j=json.load(open(p)); b=bytearray(base64.b64decode(j['buffers'][0]['uri'].split(',',1)[1]))
    A=j['accessors']; V=j['bufferViews']
    def get(i,dt,n):
        a=A[i]; v=V[a['bufferView']]; return np.frombuffer(bytes(b),dt,count=a['count']*n,offset=v['byteOffset']).reshape(a['count'],n)
    prim=j['meshes'][0]['primitives'][0]; at=prim['attributes']
    if 'COLOR_0' in at: print(p,'已有 AO，略過'); continue
    P=get(at['POSITION'],np.float32,3).astype(np.float64); N=get(at['NORMAL'],np.float32,3).astype(np.float64); I=get(prim['indices'],np.uint32,1).reshape(-1,3)
    nv=len(P); size=np.ptp(P,axis=0).max()
    # 1) 凹凸度：鄰點平均位置相對於本點、沿法線方向的偏移（凹處為正）
    acc=np.zeros((nv,3)); cnt=np.zeros(nv)
    for a,c in ((0,1),(1,2),(2,0),(1,0),(2,1),(0,2)):
        np.add.at(acc,I[:,a],P[I[:,c]]); np.add.at(cnt,I[:,a],1)
    cnt[cnt==0]=1
    # 2) 大範圍遮蔽：沿法線往外 8 個方向取樣，看附近有沒有其他頂點擋住（粗略 AO）
    from math import pi
    nb=(acc/cnt[:,None]-P); conc=(nb*N).sum(1)/size*60
    # 用網格點估計：把頂點丟進格子，數每個頂點法線前方 3% 尺寸內的頂點數
    cell=size*0.03; keys=np.floor(P/cell).astype(np.int64); from collections import defaultdict
    grid=defaultdict(list)
    for i,k in enumerate(map(tuple,keys)): grid[k].append(i)
    occ=np.zeros(nv)
    probe=P+N*cell*1.2; pk=np.floor(probe/cell).astype(np.int64)
    for i,k in enumerate(map(tuple,pk)):
        n=0
        for dx in (-1,0,1):
            for dy in (-1,0,1):
                for dz in (-1,0,1): n+=len(grid.get((k[0]+dx,k[1]+dy,k[2]+dz),()))
        occ[i]=n
    occ=(occ-np.percentile(occ,20))/(np.percentile(occ,95)-np.percentile(occ,20)+1e-9)
    ao=np.clip(1-0.35*np.clip(occ,0,1)-0.25*np.clip(conc,0,1),0.5,1)
    # 平滑兩次
    for _ in range(2):
        s=np.zeros(nv); np.add.at(s,I.reshape(-1),np.repeat(ao[I].mean(1),3)); c=np.zeros(nv); np.add.at(c,I.reshape(-1),1); ao=0.5*ao+0.5*s/np.maximum(c,1)
    col=np.repeat(ao[:,None],3,1).astype(np.float32)
    while len(b)%4: b.append(0)
    off=len(b); b+=col.tobytes()
    V.append({'buffer':0,'byteOffset':off,'byteLength':col.nbytes}); A.append({'bufferView':len(V)-1,'componentType':5126,'count':nv,'type':'VEC3'})
    at['COLOR_0']=len(A)-1
    j['buffers'][0]['byteLength']=len(b); j['buffers'][0]['uri']='data:application/octet-stream;base64,'+base64.b64encode(bytes(b)).decode()
    json.dump(j,open(p,'w'),separators=(',',':')); print(p,'AO 範圍',round(ao.min(),2),round(ao.mean(),2))
