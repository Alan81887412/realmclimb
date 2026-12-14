import json,sys,math
R=json.load(open(sys.argv[1]))
print('格數',len(R))
for key in ['LF','RF','LH','RH']:
    runs=[];cur=[];steps=0;prev=None
    for r in R:
        l=r['legs'][key]
        if l['stance']: cur.append(l['hw'])
        elif cur: runs.append(cur);cur=[]
        if prev and not l['stance']: steps+=1
        prev=l['stance']
    if cur: runs.append(cur)
    sl=max(max(math.hypot(p[0]-c[0][0],p[2]-c[0][2]) for p in c) for c in runs) if runs else 0
    rcs=sum(1 for r in R if r['legs'][key]['reach'] and r['legs'][key]['stance'])
    ab=[r['legs'][key]['abd'] for r in R]
    ang = ('肘 %.0f~%.0f'%(min(r['legs'][key]['elbow'] for r in R),max(r['legs'][key]['elbow'] for r in R))) if key[1]=='F' else ('膝 %.0f~%.0f 飛節 %.0f~%.0f'%(min(r['legs'][key]['stifle'] for r in R),max(r['legs'][key]['stifle'] for r in R),min(r['legs'][key]['hock'] for r in R),max(r['legs'][key]['hock'] for r in R)))
    print(key, '抬腳 %d 次  撐地滑最大 %.1f cm  撐地搆不到 %d 格  外張 %.0f~%.0f°  %s'%(steps, sl*100, rcs, min(ab), max(ab), ang))
hs=[r['hS'] for r in R]; hh=[r['hH'] for r in R]
dh=max(abs(hs[i+1]-hs[i]) for i in range(len(hs)-1)); dhh=max(abs(hh[i+1]-hh[i]) for i in range(len(hh)-1))
print('肩高單格最大變化 %.1f cm  髖高 %.1f cm  俯仰 %.1f~%.1f  最後朝向 %.0f°'%(dh*100,dhh*100,min(r['pitch'] for r in R),max(r['pitch'] for r in R), R[-1]['psi']*57.3))
# 左右蹄最近距離（防交叉）
mn=9
for r in R:
    for a,b in [('LF','RF'),('LH','RH')]:
        p,q=r['legs'][a]['hw'],r['legs'][b]['hw']; mn=min(mn,math.hypot(p[0]-q[0],p[2]-q[2]))
print('左右蹄水平最近距離 %.1f cm'%(mn*100))
