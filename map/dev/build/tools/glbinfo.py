import json,struct,sys
for fn in sys.argv[1:]:
    b=open(fn,'rb').read(); L=struct.unpack('<I',b[12:16])[0]; j=json.loads(b[20:20+L])
    tris=0; mins=[];maxs=[]
    for m in j['meshes']:
        for p in m['primitives']:
            a=j['accessors'][p['attributes']['POSITION']]; mins.append(a['min']);maxs.append(a['max'])
            tris+= (j['accessors'][p['indices']]['count']//3) if 'indices' in p else a['count']//3
    mn=[min(x[i] for x in mins) for i in range(3)]; mx=[max(x[i] for x in maxs) for i in range(3)]
    imgs=[(im.get('mimeType'), j['bufferViews'][im['bufferView']]['byteLength']) for im in j.get('images',[])]
    print(fn, 'tris',tris,'min',[round(v,3) for v in mn],'max',[round(v,3) for v in mx],'imgs',imgs, 'nodes',len(j['nodes']))
