# 把 map/v6 做成 GitHub /map/ 版：內嵌的 base64 幾何與貼圖拆回 .bin / .jpg 檔
import os, sys, json, base64, shutil
SRC='/home/claude/map/v6'; DST=sys.argv[1]
SKIP={'_test.html','_t'}
if os.path.exists(DST): sys.exit('DST exists: '+DST)
os.makedirs(DST)
nj=nb=ni=0; saved=0
for root,dirs,files in os.walk(SRC):
    rel=os.path.relpath(root,SRC)
    if rel.split(os.sep)[0] in SKIP: continue
    od=os.path.join(DST,rel) if rel!='.' else DST
    os.makedirs(od,exist_ok=True)
    for f in files:
        if rel=='.' and f in SKIP: continue
        sp=os.path.join(root,f); dp=os.path.join(od,f)
        if f.endswith('.json'):
            raw=open(sp,'rb').read()
            if b'"data:' in raw[:200] or b'data:application' in raw or b'data:image' in raw:
                j=json.loads(raw); stem=f[:-5]; ch=False
                for k,b in enumerate(j.get('buffers',[])):
                    u=b.get('uri','')
                    if u.startswith('data:'):
                        nm=stem+('.bin' if k==0 else '_b%d.bin'%k)
                        open(os.path.join(od,nm),'wb').write(base64.b64decode(u[u.index(',')+1:])); b['uri']=nm; nb+=1; ch=True
                for k,im in enumerate(j.get('images',[])):
                    u=im.get('uri','')
                    if u.startswith('data:'):
                        mt=u[5:u.index(';')]; ext={'image/jpeg':'.jpg','image/png':'.png'}.get(mt,'.bin')
                        nm='%s_%d%s'%(stem,k,ext)
                        open(os.path.join(od,nm),'wb').write(base64.b64decode(u[u.index(',')+1:])); im['uri']=nm; ni+=1; ch=True
                if ch:
                    out=json.dumps(j,separators=(',',':'),ensure_ascii=False).encode()
                    open(dp,'wb').write(out); nj+=1; saved+=len(raw)-len(out); continue
        os.link(sp,dp)
print('json',nj,'bin',nb,'img',ni)
