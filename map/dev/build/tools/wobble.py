import json,sys
# 抖動檢查：每條腿各角度的二階差分最大值（越大越像「抽一下」）
R=json.load(open(sys.argv[1]))
out=[]
for k in ['LF','RF','LH','RH']:
  keys=['humerus','forearm','fetlockE','carpusFlex'] if k[1]=='F' else ['femur','tibia','fetlockE']
  mx=0;at=None;nm=None
  for key in keys:
    a=[r['legs'][k].get(key) for r in R]
    if a[0] is None: continue
    for i in range(1,len(a)-1):
      d=abs(a[i+1]-2*a[i]+a[i-1])
      if d>mx: mx,at,nm=d,i,key
  out.append('%s %.1f(%s@%s)'%(k,mx,nm,at))
print('  '.join(out))
