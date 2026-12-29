"""Separate only selected hard corners. Keep all original FBX loop attributes and materials."""
from surface import *
from geo import P,j,savej,defaultdict,Counter
from layers import inspect
import sys,re,os
def split(f,out,seeds):
    root,ver=parse_fbx.parse(str(f));g=node(root,'Objects/Geometry')
    t=ids_array(g)
    raw=field(g,'Vertices',3)
    info=inspect(f)
    assert not info['issues']
    for layer,data in info['attributes'].items():
        assert data['map'] in ('ByPolygonVertex','ByPolygon','AllSame'),(f,layer)
    attrs=field(g,'LayerElementNormal/NormalsIndex',3)
    pairs=np.asarray(seeds,dtype=int).reshape(-1,2)
    active=np.unique(t[pairs[:,0],pairs[:,1]])
    mask=np.isin(t,active)
    # Group only by point ID and the original authored normals. No
    # positional weld, new UV, normal estimation, re-triangulation or retopology.
    t2=t.copy()
    edges=np.stack((t[mask],attrs[mask]),1)
    entries,index=np.unique(edges,axis=0,return_inverse=True)
    entries=entries.astype('i8')
    first=np.r_[True,np.diff(entries[:,0])!=0]
    count=np.bincount(index.ravel(),minlength=len(entries))
    biggest=np.zeros(len(raw),int)
    np.maximum.at(biggest,entries[:,0],count)
    primary=np.flatnonzero(biggest[entries[:,0]]==count)
    primary=primary[np.r_[True,np.diff(entries[primary,0])!=0]]
    more=np.ones(len(entries),bool)
    more[primary]=False
    old=entries[more,0]
    if not len(old):return
    assert len(primary)==first.sum()==len(active)
    p2=np.vstack([raw,raw[old]])
    ids=entries[:,0].copy()
    ids[more]=np.arange(len(old))+len(raw)
    t2[mask]=ids[index.ravel()]
    assert np.array_equal(p2[t2],raw[t])
    assert len(np.unique(t2))==len(np.unique(t))+len(old)
    assert np.max(t2)<2**31
    idx=t2.copy();idx[:,2]=~idx[:,2]
    replace(g,'Vertices',p2)
    replace(g,'PolygonVertexIndex',idx)
    update_edges(g,t2)
    out.parent.mkdir(parents=True,exist_ok=True)
    assert not out.exists()
    write(root,ver,out)
    assert inspect(out)==info
    return dict(sha256=digest(out),delta_bytes=out.stat().st_size-f.stat().st_size,points_before=len(raw),points_after=len(p2),affected_points=len(np.unique(old)),
        faces=len(t),new_point_ids=len(old),remapped_corners=int((t2!=t).sum()))
def seeds(record,screen,scope='visible'):
    allowed=set(screen['visible_faces'] if scope=='visible' else screen['reversed_faces'])
    return [[i,l] for i,cos in zip(record['risk']['faces'],record['risk']['point_cosines'])if i in allowed for l,w in enumerate(cos)if w<.011]
def make(d,records,visible,dst,pattern='.',scope='visible'):
    rows=j(d/'index.json')
    for path in sorted(visible.glob('*/*/*.json')):
        k=path.parent.relative_to(visible).as_posix()
        n=path.name[:-5]
        if not re.search(pattern,k+'/'+n):continue
        record=j(records/k/path.name)
        screen=j(path)
        if not screen['visible_faces']:continue
        f=d/'staged'/k/n
        assert rows[k]['final'][n]==record['sha256']==screen['sha256']==digest(f)
        dest=dst/'edits'/k/n
        if dest.exists():continue
        v=seeds(record,screen,scope)
        if not v:continue
        op=split(f,dest,v)
        if op:
            print(k,n,len(v),op['new_point_ids'],op['delta_bytes'],flush=True)
            savej(dst/'operation'/k/path.name,dict(before=digest(f),seed=v,witness=screen['witness'],op=op))
if __name__=='__main__':make(*map(P,sys.argv[1:5]),*sys.argv[5:])
