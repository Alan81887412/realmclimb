import json,sys
for p in sys.argv[1:]:
  R=json.load(open(p)); o=[]
  for k in ['LF','RF']:
    e=[r['legs'][k]['elbow'] for r in R]; o.append(f"{k} 肘 {min(e):.0f}~{max(e):.0f}")
  print(p.split('/')[-2], ' '.join(o))
