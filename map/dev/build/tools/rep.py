import json,sys
R=json.load(open(sys.argv[1]))
for key in ['LF','RF','LH','RH']:
    L=[r['legs'][key] for r in R]
    # 撐地滑動：同一次撐地內（不跨週期）蹄世界 z 的變化
    runs=[];cur=[]
    for r in R:
        l=r['legs'][key]
        if l['stance']: cur.append((l['hoof'][2]+r['zw'],l['hoof'][1]))
        elif cur: runs.append(cur);cur=[]
    if cur: runs.append(cur)
    sl=max((max(z for z,_ in c)-min(z for z,_ in c)) for c in runs) if runs else 0
    rc=sum(1 for l in L if l['reach'])
    if key[1]=='F':
        el=[l['elbow'] for l in L]; print(key,'肘 %.0f~%.0f 腕屈最大 %.0f 球節 %.0f~%.0f'%(min(el),max(el),max(l['carpusFlex'] for l in L),min(l['fetlockE'] for l in L),max(l['fetlockE'] for l in L)),end='')
    else:
        s=[l['stifle'] for l in L]; h=[l['hock'] for l in L]; print(key,'膝 %.0f~%.0f 飛節 %.0f~%.0f'%(min(s),max(s),min(h),max(h)),end='')
    print('  撐地滑 %.4f  搆不到 %d 格'%(sl,rc))
print('俯仰 %.1f~%.1f 肩高 %.3f~%.3f 髖高 %.3f~%.3f'%(min(r['pitch'] for r in R),max(r['pitch'] for r in R),min(r['hS'] for r in R),max(r['hS'] for r in R),min(r['hH'] for r in R),max(r['hH'] for r in R)))
air=sum(1 for r in R if not any(r['legs'][k]['stance'] for k in r['legs']))
print('騰空格 %d/%d'%(air,len(R)))
