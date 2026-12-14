# 用法：python3 -I hair_auto_m.py 編號(如 22) 高模.glb 低模.glb 工作資料夾 [base=base_m] [axis_k] [offset]
# 12-09：男髮型一條龍：估假人頭（脖子只在下半部找，避免頭頂藍點誤判）→ 去頭 → tuck → fit.json → pack 到 map/cc2/h/h編號.json
import sys,io,os,json,subprocess,shutil;sys.path.insert(0,'/home/claude/tools')
import glbio,numpy as np
from PIL import Image
num,hi,lo,wd=sys.argv[1:5];base=sys.argv[5] if len(sys.argv)>5 else 'base_m'
os.makedirs(wd,exist_ok=True);H=f'{wd}/h{num}_high.glb';L=f'{wd}/h{num}_low.glb';shutil.copy(hi,H);shutil.copy(lo,L)
j,acc,img=glbio.load(H);pr=j['meshes'][0]['primitives'][0];A=pr['attributes'];P=acc(A['POSITION']);UV=acc(A['TEXCOORD_0'])
ci=j['materials'][pr.get('material',0)]['pbrMetallicRoughness']['baseColorTexture']['index']
tex=np.array(Image.open(io.BytesIO(img(j['textures'][ci]['source'])[0])).convert('RGB')).astype(int);h,w=tex.shape[:2]
c=tex[np.clip((UV[:,1]%1)*h,0,h-1).astype(int),np.clip((UV[:,0]%1)*w,0,w-1).astype(int)]
B=P[((c[:,2]-c[:,0])>12)&(c.mean(1)>140)]
y0,y1=B[:,1].min(),B[:,1].max();best=(9,0)
for y in np.linspace(y0+0.25*(y1-y0),y0+0.6*(y1-y0),40):
    s=np.abs(B[:,1]-y)<.015
    if s.sum()>30:best=min(best,(np.ptp(B[s,0]),y))
neck=best[1]
Hd=B[(B[:,1]>neck+0.02)&(B[:,1]<neck+0.75)];m=np.percentile(np.abs(Hd[:,0]),99.7);E=Hd[(np.abs(Hd[:,0])>0.92*m)&(np.abs(Hd[:,0])<=m*1.02)]
ec=E.mean(0);nL,nR=(E[:,0]<0).sum(),(E[:,0]>0).sum()
print(f'neck {neck:.3f} ear half {m:.4f} center {np.round(ec,3)} L{nL} R{nR}')
ref={'base_m':('/home/claude/meshy_in/hair08_v2/out/fit.json',0.2998),'base_f':('/home/claude/meshy_in/hair15/out/fit.json',0.3147)}[base]
f=json.load(open(ref[0]));cy,cz=ec[1]-0.014,ec[2]+0.012
f.update({'base':base,'scale':float(ref[1]/m),'dummy_ear_center':[0,float(cy),float(cz)],'tuck':{'file':f'h{num}_hair_low_tuck.glb','head_center_yz':[float(cy),float(cz)],'amount':0.04,'rings':3},'note':f'12-09 auto: neck {neck:.3f} ear L{nL} R{nR}'})
if len(sys.argv)>6:f['axis_k']=[float(v) for v in sys.argv[6].split(',')]
if len(sys.argv)>7:f['offset']=[float(v) for v in sys.argv[7].split(',')]
json.dump(f,open(f'{wd}/fit.json','w'),ensure_ascii=False,indent=1)
T='/home/claude/tools/'
run=lambda *a:print(subprocess.run(['python3','-I',*a],capture_output=True,text=True,cwd=wd).stdout.strip().splitlines()[-1])
run(T+'hair_low_extract.py',os.path.basename(H),os.path.basename(L),f'h{num}_hair_low.glb')
run(T+'hair_tuck.py',f'h{num}_hair_low.glb',f'h{num}_hair_low_tuck.glb',str(cy),str(cz),'0.04','3')
run(T+'hair_pack.py',f'h{num}_hair_low_tuck.glb','fit.json',f'/home/claude/map/cc2/h/h{num}.json',','.join(map(str,f['axis_k'])),','.join(map(str,f['offset'])))
