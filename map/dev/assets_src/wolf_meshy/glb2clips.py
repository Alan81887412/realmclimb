# Meshy 帶動作的 GLB → three.js AnimationClip JSON（骨名去掉 '.'，和遊戲載入後的名字一致）
import json,struct,sys,re
src,out,prefix=sys.argv[1],sys.argv[2],sys.argv[3]
f=open(src,'rb');f.read(12);n,=struct.unpack('<I',f.read(4));f.read(4);G=json.loads(f.read(n));m,=struct.unpack('<I',f.read(4));f.read(4);B=f.read(m)
def acc(i):
    a=G['accessors'][i];bv=G['bufferViews'][a['bufferView']];nc={'SCALAR':1,'VEC3':3,'VEC4':4}[a['type']];o=bv.get('byteOffset',0)+a.get('byteOffset',0)
    assert a['componentType']==5126 and not bv.get('byteStride')
    return list(struct.unpack_from('<%df'%(a['count']*nc),B,o))
R={}
for A in G['animations']:
    tr=[];D=0
    for ch in A['channels']:
        s=A['samplers'][ch['sampler']];node=re.sub(r'[\.\[\]:/ ]','',G['nodes'][ch['target']['node']]['name']);p=ch['target']['path']
        if p=='scale':continue
        t=acc(s['input']);v=acc(s['output']);D=max(D,t[-1])
        nc=4 if p=='rotation' else 3
        # 常數軌道只留一個鍵
        if all(abs(v[i]-v[i%nc])<1e-5 for i in range(len(v))):t=[0];v=v[:nc]
        tr.append({'name':node+'.'+('quaternion' if p=='rotation' else 'position'),'type':'quaternion' if p=='rotation' else 'vector','times':[round(x,4) for x in t],'values':[round(x,5) for x in v]})
    name=prefix+A['name'];R[name]={'name':name,'duration':round(D,4),'tracks':tr,'uuid':'meshy-'+name,'blendMode':2500}
    rp=[x for x in tr if x['name']=='root.position'][0]['values'];hp=[x for x in tr if x['name']=='hips.position']
    print(name,'dur',round(D,3),'tracks',len(tr),'root Δ',[round(rp[-3+i]-rp[i],3) for i in range(3)] if len(rp)>3 else 'const','posTracks',sum(1 for x in tr if x['type']=='vector' and len(x['times'])>1))
json.dump(R,open(out,'w'),separators=(',',':'))
