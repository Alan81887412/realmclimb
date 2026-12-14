# 用法：unembed.py <來源資料夾> <目的資料夾> 名稱...  讀 <名稱>p.json（壓縮後），內嵌的幾何與貼圖拆成 <名稱>.bin、<名稱>_<i>.jpg
import sys,os,json,base64
src,dst=sys.argv[1],sys.argv[2]
for stem in sys.argv[3:]:
    j=json.load(open(os.path.join(src,stem+'p.json')))
    for k,b in enumerate(j.get('buffers',[])):
        u=b.get('uri','')
        if u.startswith('data:'):
            nm=stem+('.bin' if k==0 else '_b%d.bin'%k);open(os.path.join(dst,nm),'wb').write(base64.b64decode(u[u.index(',')+1:]));b['uri']=nm
        elif u and not u.startswith('data:'):
            nm=stem+('_b%d.bin'%k);open(os.path.join(dst,nm),'wb').write(open(os.path.join(src,os.path.basename(u)),'rb').read());b['uri']=nm
    for k,im in enumerate(j.get('images',[])):
        u=im.get('uri','')
        if u.startswith('data:'):
            mt=u[5:u.index(';')];ext={'image/jpeg':'.jpg','image/png':'.png'}.get(mt,'.bin');nm='%s_%d%s'%(stem,k,ext)
            open(os.path.join(dst,nm),'wb').write(base64.b64decode(u[u.index(',')+1:]))
        else:
            ext=os.path.splitext(u)[1];nm='%s_%d%s'%(stem,k,ext);open(os.path.join(dst,nm),'wb').write(open(os.path.join(src,os.path.basename(u)),'rb').read())
        im['uri']=nm
    open(os.path.join(dst,stem+'.json'),'w').write(json.dumps(j,separators=(',',':')))
    print(stem,[b.get('uri') for b in j['buffers']],[i['uri'] for i in j.get('images',[])])
