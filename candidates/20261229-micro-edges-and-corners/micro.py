"""Collapse only numerical short edges in files with native Blender corner alerts.
All displacements end on an existing coordinate. Keep surviving faces in original order.
"""
from surface import *
from pathlib import Path as P
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
from layers import inspect
import json,sys,tempfile
from hard_edges import split
def face_area(t):
    return .5*np.linalg.norm(np.cross(t[:,1]-t[:,0],t[:,2]-t[:,0]),axis=1)
def collapse(f,dst,active=True):
    root,ver=parse_fbx.parse(str(f))
    g=node(root,'Objects/Geometry')
    layers=inspect(f)
    assert not layers['issues'] and all(r['map'] in ('ByPolygonVertex','ByPolygon','AllSame')for r in layers['attributes'].values())
    t=ids_array(g)
    p=field(g,'Vertices',3)
    raw=p[t];area=face_area(raw)
    d=np.linalg.norm(raw-np.roll(raw,-1,axis=1),axis=2)
    marked=(d<.000012)&(area[:,None]<.000050)
    if not active:marked[:]=False
    if not marked.any():return None
    pts,inv=np.unique(p,axis=0,return_inverse=True);inv=inv.ravel()
    u=inv[t]
    i,j=u[marked],np.roll(u,-1,axis=1)[marked]
    n,group=connected_components(coo_matrix((np.ones(len(i)),(i,j)),shape=(len(pts),)*2),directed=False)
    # Preserve the endpoint with the most incident physical area. Point IDs
    # remain distinct on separate hard edges and material boundaries.
    covered=np.bincount(u.ravel(),weights=np.repeat(area,3),minlength=len(pts))
    lookup=np.arange(len(pts))
    for k in np.unique(group[i]):
        idx=np.flatnonzero(group==k)
        lookup[idx]=idx[np.argmax(covered[idx])]
    updated=pts[lookup[inv]]
    peak=np.linalg.norm(updated-p,axis=1).max()
    assert peak<=.000012,peak
    new=updated[t]
    keep=~(new==np.roll(new,-1,axis=1)).all(2).any(1)
    dropped=np.flatnonzero(~keep)
    assert len(dropped) and np.array_equal(~keep,marked.any(1))
    moved=(new!=raw).any((1,2))&keep
    assert np.all(face_area(new[keep])>1.e-10)
    uv=map_uv(g);N=normals(g)
    N2=N.copy()
    drift=0.
    if moved.any():
        before=normal(raw[moved]);after=normal(new[moved])
        ndot=(before*after).sum(1)
        drift=float(np.degrees(np.arccos(np.clip(ndot.min(),-1.,1.))))
        assert drift<.1,drift
        # Preserve the authored normals to within the original angular tolerance.
        assert np.min((N[moved]*after[:,None]).sum(2))>.999,ndot.min()
    for label,arr in tangent_data(g):
        if moved.any():
            basis=tangent_basis(new[moved],uv[moved],N2[moved])
            arr[moved]=basis[int('Binormal'in label)]
        replace(g,label,arr[keep])
    for layer,elem,ind,width in [('Normal','Normals','NormalsIndex',3),('UV','UV','UVIndex',2)]:
        sec=node(g,'LayerElement'+layer)
        assert val(sec,'MappingInformationType')==b'ByPolygonVertex' and val(sec,'ReferenceInformationType')==b'IndexToDirect'
        order=field(sec,ind,3)[keep]
        used,index=np.unique(order.ravel(),return_inverse=True)
        replace(sec,elem,field(sec,elem,width)[used]);replace(sec,ind,index)
    if any(e.id==b'LayerElementSmoothing'for e in g.elems):
        assert val(g,'LayerElementSmoothing/MappingInformationType')==b'ByPolygon'
        replace(g,'LayerElementSmoothing/Smoothing',field(g,'LayerElementSmoothing/Smoothing',1)[keep])
    assert val(g,'LayerElementMaterial/MappingInformationType')==b'AllSame'
    used,t2=np.unique(t[keep].ravel(),return_inverse=True)
    t2=t2.reshape(-1,3);p2=updated[used]
    replace(g,'Vertices',p2)
    idx=t2.copy();idx[:,2]=~idx[:,2];replace(g,'PolygonVertexIndex',idx)
    update_edges(g,t2)
    assert np.array_equal(corners(g),new[keep])and np.array_equal(map_uv(g),uv[keep])and np.array_equal(normals(g),N2[keep])
    assert np.array_equal(corners(g)[~moved[keep]],raw[keep&~moved])
    dst.parent.mkdir(exist_ok=True,parents=True);assert not dst.exists()
    write(root,ver,dst)
    assert not inspect(dst)['issues']
    return dict(removed=dropped.tolist(),changed=np.flatnonzero(moved).tolist(),discarded_m2=float(area[~keep].sum()),
        endpoint_max_um=float(peak*1.e6),max_face_angle_deg=drift,original=len(t),surviving=len(t2),
        topo_before=topology(p,t,1e-5),topo_after=topology(p2,t2,1e-5))
def apply(src,cache,dst,record,config):
    assert digest(src)==record['sha256']
    ca=np.load(cache)
    t=ca['t'];tri=ca['p'][t].astype('f8')
    threshold=config.get('split_m2')
    op={}
    with tempfile.TemporaryDirectory()as temp:
        first=src
        if threshold is not None:
            mark=face_area(tri)>=threshold
            mark[record['risk']['faces']]=True
            ids=np.where(mark)[0]
            seeds=np.c_[np.repeat(ids,3),np.tile(np.arange(3),len(ids))]
            first=P(temp)/src.name
            raw=ids_array(node(parse_fbx.parse(str(src))[0],'Objects/Geometry'))
            assert np.array_equal(t,raw)
            r=split(src,first,seeds)
            if r:op['split']=r
            else:first=src
        if config.get('collapse'):
            op['clean']=collapse(first,dst)
            assert op['clean']
        else:
            assert first!=src
            dst.parent.mkdir(parents=True,exist_ok=True)
            with dst.open('xb')as f:f.write(first.read_bytes())
    op.update(sha256=digest(dst),delta_bytes=dst.stat().st_size-src.stat().st_size)
    return op
