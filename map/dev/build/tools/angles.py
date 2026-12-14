# 每格每條腿關節角度表＋超出犬科解剖範圍標記：python3 tools/angles.py report.json out.csv
import json,sys,csv
R=json.load(open(sys.argv[1]))
LIM={'elbow':(70,172),'carpusFlex':(-35,120),'stifle':(45,160),'hock':(75,160)}
w=csv.writer(open(sys.argv[2],'w',newline='',encoding='utf-8-sig'))
w.writerow(['格','腿','撐地','肘/膝','腕屈/飛節','掌傾','搆不到','超出範圍'])
bad=0
for i,r in enumerate(R):
    for k in ['LF','RF','LH','RH']:
        l=r['legs'][k]; f=('elbow','carpusFlex') if k[1]=='F' else ('stifle','hock')
        fl=[n for n in f if not(LIM[n][0]<=l[n]<=LIM[n][1])]
        bad+=bool(fl)
        w.writerow([i,k,int(l['stance']),round(l[f[0]],1),round(l[f[1]],1),round(l.get('pawTilt',0),1),int(bool(l['reach'])),' '.join(fl)])
print(sys.argv[1],'超出範圍 %d 腿格'%bad)
