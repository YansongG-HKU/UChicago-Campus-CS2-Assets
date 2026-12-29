"""Repair only the FBX ByPolygon smoothing array. Keep every other property byte for byte."""
from pathlib import Path
import sys, json, zlib, struct, hashlib, collections
import numpy as np
from fbx_helpers import parse_fbx, val, node, corners, normals, same, replace
def check(a,b):
    if not a:raise ValueError(b)
def digest(data):return hashlib.sha256(data).hexdigest()
def read(p):return json.loads(Path(p).read_text())
def writej(p,d):
    with Path(p).open('x') as f:json.dump(d,f,indent=1);f.write('\n')
def patch(d,old,new,level=9):
    version=int.from_bytes(d[23:27],'little')
    check(version in (7400,7500),version)
    H=struct.Struct('<IIIB' if version==7400 else '<QQQB')
    a=bytearray(d[:27]);hits=[]
    def visit(i,path):
        end,count,size,label=H.unpack_from(d,i)
        if not end:
            check(d[i:i+H.size]==bytes(H.size),'end marker')
            a.extend(bytes(H.size))
            return i+H.size,True
        destination=len(a)
        j=i+H.size+label
        name=d[i+H.size:j]
        children=j+size
        check(children<=end<=len(d),'node length')
        a.extend(d[i:j])
        here=path+(name,)
        if here==(b'Objects',b'Geometry',b'LayerElementSmoothing',b'Smoothing'):
            check(count==1 and d[j:j+1]==b'i','smoothing encoding')
            n,encoded,nb=struct.unpack_from('<III',d,j+1)
            payload=d[j+13:children]
            check(len(payload)==nb and n==len(old),'array extent')
            check((zlib.decompress(payload) if encoded else payload)==old.astype('<i4').tobytes(),'prior flags')
            plain=new.astype('<i4').tobytes()
            if encoded:plain=zlib.compress(plain,level)
            out=struct.pack('<cIII',b'i',len(new),encoded,len(plain))+plain
            a.extend(out)
            hits.append(n);size=len(out)
        else:a.extend(d[j:children])
        p=children
        while p<end:
            p,stop=visit(p,here)
            if stop:break
        check(p==end,'children')
        H.pack_into(a,destination,len(a),count,size,label)
        return end,False
    i=27
    while True:
        i,done=visit(i,())
        if done:break
    check(len(hits)==1,'smoothing count')
    check(len(d)-i-160==16-(i+20)%16 and not any(d[i+20:-140]),'footer')
    a.extend(d[i:i+20]);a.extend(bytes(16-len(a)%16));a.extend(d[-140:])
    return bytes(a)
def geometry(f):return node(parse_fbx.parse(str(f))[0],'Objects/Geometry')
def sm(g):
    e=node(g,'LayerElementSmoothing')
    check(val(e,'MappingInformationType')==b'ByPolygon' and val(e,'ReferenceInformationType')==b'Direct','mapping')
    return np.asarray(val(e,'Smoothing'))
def rows(g):
    p=np.array(val(g,'PolygonVertexIndex'))
    check(len(p)%3==0 and np.array_equal(p<0,np.arange(len(p))%3==2),'triangles')
    return len(p)//3
def faces(g):
    xyz=corners(g);scale=1e5
    for t in np.round(xyz*scale).astype('i8'):yield tuple(sorted(map(tuple,t)))
def plan(g,prior):
    old=sm(g);n=rows(g)
    check(len(old)!=n and set(np.unique(old))<={0,1},'expected an old polygon count')
    if not np.any(old):
        return np.zeros(n,'i4'),dict(rule='constant flat',retained=0)
    src=geometry(prior)
    check(len(old)==rows(src) and np.array_equal(old,sm(src)),'reference flags')
    lookup={}
    for t,s in zip(faces(src),old,strict=True):
        check(lookup.setdefault(t,s)==s,'ambiguous face')
    ids=np.fromiter((lookup.get(t,-1) for t in faces(g)),dtype='i4',count=n)
    curved=np.ptp(normals(g),axis=1).max(axis=1)>1e-5
    check(not (curved & (ids<0)).any(),('unmapped curved faces',int((curved & (ids<0)).sum())))
    check(int((ids==1).sum())==int(old.sum()),('smoothed count',int((ids==1).sum()),int(old.sum())))
    return (ids==1).astype('i4'),dict(rule='coordinate correspondence',retained=int((ids>=0).sum()),varying_corner_normals=int(curved.sum()),new_flat=int((ids<0).sum()))
def repair(path,tech,out):
    doc,version=parse_fbx.parse(str(path));g=node(doc,'Objects/Geometry')
    old=sm(g)
    new,proof=plan(g,tech)
    data=path.read_bytes()
    result=patch(data,old,new)
    out.parent.mkdir(parents=True,exist_ok=True)
    with out.open('xb') as f:f.write(result)
    replace(g,'LayerElementSmoothing/Smoothing',new)
    trial,v=parse_fbx.parse(str(out));check(v==version,'version')
    same(doc,trial)
    check(any(patch(result,new,old,i)==data for i in (9,1,6,2,3,4,5,7,8,0)),'exact inverse')
    return dict(**proof,before=len(old),after=len(new),on=int(new.sum()),previous=digest(data),final=digest(result),original_bytes=len(data),bytes=len(result),technical=digest(tech.read_bytes()))
if __name__=='__main__':
    src,tech,layerfile,out=map(Path,sys.argv[1:])
    result={}
    for k,x in read(layerfile).items():
        if not x['issues']:continue
        check(len(x['issues'])==1 and x['issues'][0][0]=='Smoothing',k)
        print(k,flush=True)
        result[k]=repair(src/k,tech/k,out/k)
    writej(out/'remap.json',result)
