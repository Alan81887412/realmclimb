# 簡易 GLB 讀寫（單一 mesh、三角形），給頭髮去頭用
import json, struct, numpy as np
CT={5126:np.float32,5123:np.uint16,5125:np.uint32,5121:np.uint8,5122:np.int16}
NC={'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4}
def load(path):
    if path.endswith('.json'):   # 12-10：捏臉頁用的內嵌 base64 glTF json
        import base64; j=json.load(open(path)); bin_=base64.b64decode(j['buffers'][0]['uri'].split(',',1)[1])
    else:
        b=open(path,'rb').read(); assert b[:4]==b'glTF'
        jl=struct.unpack('<I',b[12:16])[0]; j=json.loads(b[20:20+jl]); o=20+jl
        bl=struct.unpack('<I',b[o:o+4])[0]; bin_=b[o+8:o+8+bl]
    def acc(i):
        a=j['accessors'][i]; bv=j['bufferViews'][a['bufferView']]; off=bv.get('byteOffset',0)+a.get('byteOffset',0)
        dt=np.dtype(CT[a['componentType']]); n=NC[a['type']]; cnt=a['count']; st=bv.get('byteStride',0)
        if st and st!=dt.itemsize*n:
            raw=np.frombuffer(bin_,np.uint8,count=st*cnt,offset=off).reshape(cnt,st)[:,:dt.itemsize*n].copy()
            arr=raw.view(dt).reshape(cnt,n)
        else: arr=np.frombuffer(bin_,dt,count=cnt*n,offset=off).reshape(cnt,n)
        return arr.astype(np.float32) if dt==np.float32 else arr
    def img(i):
        im=j['images'][i]; bv=j['bufferViews'][im['bufferView']]; off=bv.get('byteOffset',0)
        return bin_[off:off+bv['byteLength']], im.get('mimeType','image/png')
    return j,acc,img
def write(path, pos, nrm, uv, idx, images, matj):
    # images: list of (bytes, mime); matj: material dict referencing textures 0..n-1 (one texture per image)
    chunks=[];views=[];accs=[]
    def add(data,target=None):
        off=sum(len(c) for c in chunks); pad=(-len(data))%4; chunks.append(data+b'\0'*pad)
        v={'buffer':0,'byteOffset':off,'byteLength':len(data)}
        if target:v['target']=target
        views.append(v); return len(views)-1
    def addacc(arr,ctype,typ,target,minmax=False):
        vi=add(arr.tobytes(),target); a={'bufferView':vi,'componentType':ctype,'count':len(arr),'type':typ}
        if minmax:a['min']=arr.min(0).tolist();a['max']=arr.max(0).tolist()
        accs.append(a); return len(accs)-1
    attrs={'POSITION':addacc(pos.astype(np.float32),5126,'VEC3',34962,True)}
    if nrm is not None: attrs['NORMAL']=addacc(nrm.astype(np.float32),5126,'VEC3',34962)
    if uv is not None: attrs['TEXCOORD_0']=addacc(uv.astype(np.float32),5126,'VEC2',34962)
    ia=addacc(idx.astype(np.uint32).reshape(-1),5125,'SCALAR',34963)
    imgs=[];texs=[]
    for k,(data,mime) in enumerate(images): vi=add(data); imgs.append({'bufferView':vi,'mimeType':mime}); texs.append({'source':k,'sampler':0})
    j={'asset':{'version':'2.0','generator':'realmclimb-tools'},'scene':0,'scenes':[{'nodes':[0]}],'nodes':[{'mesh':0,'name':'hair'}],
       'meshes':[{'primitives':[{'attributes':attrs,'indices':ia,'material':0}]}],'materials':[matj],'accessors':accs,'bufferViews':views,
       'buffers':[{'byteLength':sum(len(c) for c in chunks)}],'samplers':[{'magFilter':9729,'minFilter':9987}]}
    if imgs: j['images']=imgs; j['textures']=texs
    js=json.dumps(j,separators=(',',':')).encode(); js+=b' '*((-len(js))%4); bin_=b''.join(chunks)
    out=b'glTF'+struct.pack('<II',2,12+8+len(js)+8+len(bin_))+struct.pack('<I',len(js))+b'JSON'+js+struct.pack('<I',len(bin_))+b'BIN\0'+bin_
    open(path,'wb').write(out)

def write_multi(path, prims):
    # prims: list of (pos, nrm, uv, idx, images, matj)；每個 primitive 一個材質，貼圖索引自動位移
    import copy
    chunks=[];views=[];accs=[];imgs=[];texs=[];mats=[];P=[]
    def add(data,target=None):
        off=sum(len(c) for c in chunks); pad=(-len(data))%4; chunks.append(data+b'\0'*pad)
        v={'buffer':0,'byteOffset':off,'byteLength':len(data)}
        if target:v['target']=target
        views.append(v); return len(views)-1
    def addacc(arr,ctype,typ,target,minmax=False):
        vi=add(arr.tobytes(),target); a={'bufferView':vi,'componentType':ctype,'count':len(arr),'type':typ}
        if minmax:a['min']=arr.min(0).tolist();a['max']=arr.max(0).tolist()
        accs.append(a); return len(accs)-1
    def shift(o,k):
        if isinstance(o,dict):
            return {kk:(vv+k if kk=='index' and isinstance(vv,int) else shift(vv,k)) for kk,vv in o.items()}
        return o
    for pos,nrm,uv,idx,images,matj in prims:
        attrs={'POSITION':addacc(pos.astype(np.float32),5126,'VEC3',34962,True)}
        if nrm is not None: attrs['NORMAL']=addacc(nrm.astype(np.float32),5126,'VEC3',34962)
        if uv is not None: attrs['TEXCOORD_0']=addacc(uv.astype(np.float32),5126,'VEC2',34962)
        ia=addacc(idx.astype(np.uint32).reshape(-1),5125,'SCALAR',34963)
        k0=len(texs)
        for data,mime in images:
            vi=add(data); imgs.append({'bufferView':vi,'mimeType':mime}); texs.append({'source':len(imgs)-1,'sampler':0})
        mats.append(shift(copy.deepcopy(matj),k0))
        P.append({'attributes':attrs,'indices':ia,'material':len(mats)-1})
    j={'asset':{'version':'2.0','generator':'realmclimb-tools'},'scene':0,'scenes':[{'nodes':[0]}],'nodes':[{'mesh':0,'name':'model'}],
       'meshes':[{'primitives':P}],'materials':mats,'accessors':accs,'bufferViews':views,
       'buffers':[{'byteLength':sum(len(c) for c in chunks)}],'samplers':[{'magFilter':9729,'minFilter':9987}],'images':imgs,'textures':texs}
    js=json.dumps(j,separators=(',',':')).encode(); js+=b' '*((-len(js))%4); bin_=b''.join(chunks)
    out=b'glTF'+struct.pack('<II',2,12+8+len(js)+8+len(bin_))+struct.pack('<I',len(js))+b'JSON'+js+struct.pack('<I',len(bin_))+b'BIN\0'+bin_
    open(path,'wb').write(out)
