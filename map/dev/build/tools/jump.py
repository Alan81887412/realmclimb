import json,sys
R=json.load(open(sys.argv[1])); k=sys.argv[2]; f=sys.argv[3]; n=int(sys.argv[4]) if len(sys.argv)>4 else 1
v=[r['legs'][k][f] for r in R]
idx=sorted(range(len(v)-1),key=lambda i:-abs(v[i+1]-v[i]))[:n]
for i in idx:
  print('---',i)
  for j in range(max(0,i-3),min(len(R),i+4)):
    l=R[j]['legs'][k]; print(j,'%.2fs'%R[j]['t'],R[j]['g'],'st',int(l['stance']),'s %.2f'%l['s'],f,'%.0f'%l[f],'reach',l['reach'] and round(l['reach'],3),'tilt %.0f'%l['pawTilt'],'tgt',[round(x,3) for x in l['target']], 'hH %.3f hS %.3f'%(R[j]['hH'],R[j]['hS']))
