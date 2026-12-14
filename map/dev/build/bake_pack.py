# 用法：python3 -I pack.py 低模.glb 前綴（前綴_c.png、前綴_n.png）輸出.glb [nonrm]
import sys; sys.path.insert(0,'/home/claude/tools'); import glbio, numpy as np
lo,pre,dst=sys.argv[1:4]; nonrm=len(sys.argv)>4
j,acc,img=glbio.load(lo); pr=j['meshes'][0]['primitives'][0]
pos=acc(pr['attributes']['POSITION']); nrm=acc(pr['attributes']['NORMAL']) if 'NORMAL' in pr['attributes'] else None
uv=acc(pr['attributes']['TEXCOORD_0']); idx=acc(pr['indices'])
ims=[(open(pre+'_c.png','rb').read(),'image/png')]
mat={'pbrMetallicRoughness':{'baseColorTexture':{'index':0},'metallicFactor':0,'roughnessFactor':1}}
if not nonrm: ims.append((open(pre+'_n.png','rb').read(),'image/png')); mat['normalTexture']={'index':1}
glbio.write(dst,pos,nrm,uv,idx,ims,mat); print('ok',dst,len(pos),len(idx)//3 if idx.ndim==1 else len(idx))
