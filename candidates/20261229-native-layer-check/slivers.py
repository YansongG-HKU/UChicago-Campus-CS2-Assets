"""Drop only a face with identical serialized FP32 points and zero area in the saved Blender readback."""
from flags import *
from fbx_helpers import write,field
def reduce(f,cache,out):
    doc,ver=parse_fbx.parse(str(f));g=node(doc,'Objects/Geometry')
    n=rows(g);raw=corners(g);m=np.load(cache)
    T=m['t'];B=m['p'][T]
    check(n==len(T),f.name)
    equal=lambda x:np.any(np.all(x==np.roll(x,1,axis=1),axis=2),axis=1)
    loss=equal(B)
    check(loss.sum()==1 and np.array_equal(loss,equal(raw.astype('f4'))),f.name)
    x=raw[loss][0];amount=float(np.linalg.norm(np.cross(x[1]-x[0],x[2]-x[0]))*.5)
    check(0<amount<1e-7,'not a numerical fragment')
    keep=~loss
    check(set(el.id for el in g.elems if el.id.startswith(b'LayerElement'))==set(b'LayerElement'+s for s in [b'Normal',b'Tangent',b'Binormal',b'UV',b'Material']),'unexpected attributes')
    check(val(g,'LayerElementMaterial/MappingInformationType')==b'AllSame','materials')
    for layer,value,index,width in [('Normal','Normals','NormalsIndex',3),('UV','UV','UVIndex',2)]:
        h=node(g,'LayerElement'+layer)
        check(val(h,'MappingInformationType')==b'ByPolygonVertex' and val(h,'ReferenceInformationType')==b'IndexToDirect','mapping')
        vi=field(h,index,3)[keep]
        pool=field(h,value,width)
        used,ids=np.unique(vi.ravel(),return_inverse=True)
        replace(h,value,pool[used])
        replace(h,index,ids)
        check(np.array_equal(field(h,value,width)[field(h,index,3)],pool[vi]),layer)
    for layer in ('Binormal','Tangent'):
        h=node(g,'LayerElement'+layer)
        check(val(h,'MappingInformationType')==b'ByPolygonVertex' and val(h,'ReferenceInformationType')==b'Direct','mapping')
        replace(h,layer+'s',field(h,layer+'s',9)[keep])
    idx=field(g,'PolygonVertexIndex',3)[keep];idx[:,-1]=~idx[:,-1]
    p=field(g,'Vertices',3)
    used,ids=np.unique(idx.ravel(),return_inverse=True)
    replace(g,'Vertices',p[used])
    t=ids.reshape(-1,3);a=t.ravel();b=np.roll(t,-1,axis=1).ravel()
    edges=np.stack([np.minimum(a,b),np.maximum(a,b)],axis=1)
    first=np.unique(edges,axis=0,return_index=True)[1]
    replace(g,'Edges',np.sort(first))
    t[:,-1]=~t[:,-1]
    replace(g,'PolygonVertexIndex',t)
    check(np.array_equal(raw[keep],corners(g)),'changed vertex')
    out.parent.mkdir(parents=True,exist_ok=True)
    check(not out.exists(),str(out));write(doc,ver,out)
    return dict(before=n,after=n-1,dropped=int(np.flatnonzero(loss)[0]),area_before=amount,local=x.tolist(),previous=digest(f.read_bytes()),final=digest(out.read_bytes()),original_bytes=f.stat().st_size,bytes=out.stat().st_size,removed_vertices=len(p)-len(used))
if __name__=='__main__':
    src,out=map(Path,sys.argv[1:]);results={}
    for k in read(src/'index.json'):
        d=src/'cache'/k
        for f,x in read(d/'reopen.json').items():
            if not x['zero']:continue
            key=k+'/'+f
            check(x['zero']==1 and digest((src/'staged'/key).read_bytes())==x['sha'],key)
            results[key]=reduce(src/'staged'/key,d/(f+'.npz'),out/key)
            print(key,results[key]['dropped'])
    writej(out/'remap.json',results)
