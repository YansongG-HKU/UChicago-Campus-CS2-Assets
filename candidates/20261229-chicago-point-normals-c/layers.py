"""Check arrays on their declared domain including Blender polygon smoothing."""
from pathlib import Path
import array,sys,json,numpy as np,collections,csv,hashlib
from fbx_helpers import val,node,parse_fbx
def inspect(f):
    doc,v=parse_fbx.parse(str(f));g=node(doc,'Objects/Geometry')
    p=np.frombuffer(val(g,'PolygonVertexIndex'),dtype='<i4')
    counts={b'AllSame':1,b'ByPolygon':int((p<0).sum()),b'ByPolygonVertex':len(p),b'ByEdge':len(val(g,'Edges')),b'ByVertice':len(val(g,'Vertices'))//3}
    counts[b'ByVertex']=counts[b'ByVertice']
    a={'version':v,'polygons':counts[b'ByPolygon'],'loops':len(p),'attributes':{}}
    errors=[]
    for el in g.elems:
        if not el.id.startswith(b'LayerElement'):continue
        m=val(el,'MappingInformationType')
        mode=val(el,'ReferenceInformationType')
        tag=el.id[12:].decode()
        size=counts[m]
        arrs={k.id.decode():np.array(k.props[0])for k in el.elems if k.props and isinstance(k.props[0],array.array)}
        fields={n:len(z) for n,z in arrs.items()}
        item={'map':m.decode(),'ref':mode.decode(),'fields':fields}
        a['attributes'][tag]=item
        for n,z in arrs.items():
            if n in ('Smoothing','Materials'):
                x,c=np.unique(z,return_counts=True);item['histogram']={str(i):int(j)for i,j in zip(x,c)}
            if n.endswith('Index') or n in ('Materials','Smoothing','EdgeCrease'):
                if len(z)!=size:errors.append((n,len(z),size))
            elif n in ['UV','Normals','Binormals','Tangents','Colors']:
                width={'UV':2,'Colors':4}.get(n,3)
                if len(z)%width:errors.append((n,'width',width))
                if not np.isfinite(z).all():errors.append((n,'finite',None))
                if mode==b'Direct':
                    if len(z)!=width*size:errors.append((n,len(z),width*size))
                elif mode==b'IndexToDirect':
                    indices=arrs[n+'Index']
                    if indices.max()>=len(z)//width or indices.min()<0:errors.append((n,'index',None))
                else:errors.append((n,'mode',None))
            else:errors.append((n,'unknown',None))
    return {**a,'issues':errors}
def main(src,out):
    r={};c=collections.Counter()
    for f in sorted(src.glob('*/*/*.fbx')):
        z=inspect(f);p=f.relative_to(src).as_posix()
        r[p]=z
        if z['issues']:
            c.update(q[0] for q in z['issues'])
            print(p,z['issues'],z['attributes'].get('Smoothing',{}).get('histogram'),flush=True)
    print('Scanned',len(r),'files',c)
    with out.open('x') as f:json.dump(r,f,indent=1)
if __name__=='__main__':main(*map(Path,sys.argv[1:]))
