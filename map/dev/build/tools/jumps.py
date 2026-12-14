import json,sys
R=json.load(open(sys.argv[1])); thr=float(sys.argv[2]) if len(sys.argv)>2 else 6
for k in ['LF','RF','LH','RH']:
  prev=None; mx=0; worst=None
  for i,r in enumerate(R):
    l=r['legs'][k]
    cur=[l.get('femur',l.get('humerus')),l.get('tibia',l.get('forearm')),l['fetlockE']]
    if prev:
      d=max(abs(a-b) for a,b in zip(cur,prev))
      if d>mx: mx=d; worst=i
    prev=cur
  print(k,'單格最大變化 %.1f° 在第 %s 格'%(mx,worst))
