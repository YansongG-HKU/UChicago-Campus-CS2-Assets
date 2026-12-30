"""Closed section lofts from measured model corners, with pre-existing planar FBX material maps."""
import numpy as np,shapely
from surface import normal,topology

def footprint_ring(points,z):
    return np.column_stack([np.asarray(points,dtype='f8'),np.full(len(points),z,'f8')])
def panel(vertices):
    return np.asarray(vertices,dtype='f8')[[[0,1,2],[0,2,3]]]
def fill_ring(p,up=True):
    poly=shapely.Polygon(p[:,:2])
    assert poly.is_valid
    tris=[]
    for tri in shapely.get_parts(shapely.constrained_delaunay_triangles(poly)):
        xyz=np.c_[shapely.get_coordinates(tri)[:3,:2],[p[0,2]]*3]
        if (normal(xyz[None])[0,2]>0)!=up:xyz=xyz[::-1]
        tris.append(xyz)
    out=np.stack(tris)
    assert len(out)==len(p)-2
    return out
def map_face(obj,idx,axis,sign):
    faces=obj.tri[idx]
    sel=normal(faces)[:,axis]*sign>.9999
    assert sel.sum()==2,(obj.name,idx,axis,sign,sel.sum())
    C=faces[sel].reshape(-1,3)
    pixels=obj.q[idx[sel]].reshape(-1,2)
    xy=[i for i in range(3) if i!=axis]
    lo=C[:,xy].min(0)
    hi=C[:,xy].max(0)
    design=np.c_[(C[:,xy]-lo)/(hi-lo),np.ones(len(C))]
    matrix=np.linalg.lstsq(design,pixels,rcond=None)[0]
    err=np.max(abs(design@matrix-pixels))
    assert err<1e-4,(obj.name,idx,err)
    def uv(coords,normalized=False):
        x=np.asarray(coords)
        pairs=x if normalized else (x[...,xy]-lo)/(hi-lo)
        assert pairs.min()>-.003 and pairs.max()<1.003,(pairs.min(),pairs.max())
        return np.clip(pairs,0,1)@matrix[:2]+matrix[2]
    return uv

def mapped(t,fn):
    x=t[:,:,:2]
    span=np.ptp(x,axis=(0,1))
    return fn((x-x.min((0,1)))/span,True)

def low(near,mid,far,out):
    # Four overlapping LOD2 boxes have one cross-shaped LOD1 profile.
    # Match its 22.85 roof, the 23.70 parapet with 0.50 lip, and 19.30–19.60 cornice.
    original=far.group(22,28,34,40)
    outline=np.array([[-17,-16],[17,-16],[17,-6],[29.25,-6],[29.25,24],[15,24],
        [15,38.25],[-15,38.25],[-15,24],[-29.25,24],[-29.25,-6],[-17,-6]],'f8')
    # Columns identify the source box that actually owns the visible outside face.
    ids=[40,40,28,28,28,22,22,22,34,34,34,40]
    corners=[]
    for i,x in enumerate(outline):
        d=x-outline[i-1];e=outline[(i+1)%len(outline)]-x
        outward=(d/np.linalg.norm(d)+e/np.linalg.norm(e))*[1,1]
        corners.append([outward[1],-outward[0]])
    offsets=np.array(corners)
    rings=[footprint_ring(outline+offsets*w,z) for w,z in
           [(0,2.385),(0,19.3),(.95,19.3),(.95,19.6),(0,19.6),(.1,23.95),(-.6,23.95),(-.6,22.85)]]
    # Measure all distinctive profile levels against both high-detail tiers.
    for obj in (near,mid):
        for z in [19.3,19.6,22.85,23.7]:
            assert (abs(obj.p[:,2]-z)<1e-4).any()
        for x,y in outline:
            assert (np.linalg.norm(obj.p[:,:2]-[x,y],axis=1)<.001).any() or x in (-17.,17.,15.,-15.)
    parts=[];maps=[]
    for level,(a,b) in enumerate(zip(rings,rings[1:])):
        for i,id in enumerate(ids):
            j=(i+1)%len(outline)
            t=panel([a[i],a[j],b[j],b[i]])
            d=outline[j]-outline[i]
            side=np.array([d[1],-d[0]])
            axis=np.argmax(abs(side))
            uv=map_face(far,far.group(id),axis,np.sign(side[axis]))
            ref=t.copy()
            # Each new horizontal return takes a distinct height strip from the
            # same wall texture. All exposed vertical spans retain their original scale.
            if level in (0,1,2,3,4,5,6):
                h0,h1={0:(2.4,19.3),4:(19.6,23.7),1:(18.65,19.3),2:(19.3,19.6),3:(19.6,20.25),5:(23.2,23.7),6:(23.7,22.85)}[level]
                ref=panel([[*outline[i],h0],[*outline[j],h0],[*outline[j],h1],[*outline[i],h1]])
            parts.append(t);maps.append(uv(ref))
    for ring,up in [(rings[-1],True),(rings[0],False)]:
        t=fill_ring(ring,up)
        parts.append(t);maps.append(mapped(t,map_face(far,far.group(22),2,1 if up else -1)))
    tris=np.concatenate(parts);atlas=np.concatenate(maps)
    p=tris.reshape(-1,3);diagnostic=topology(p,np.arange(len(p)).reshape(-1,3))
    assert not any(diagnostic.values()),diagnostic
    from low_detail import details
    from corner_normals import repair
    from pathlib import Path
    from tempfile import TemporaryDirectory
    from fbx_helpers import digest
    t2,u2,id2=details(mid,far)
    detail=topology(t2.reshape(-1,3),np.arange(t2.size//3).reshape(-1,3),1e-5)
    assert not any(detail.values()),detail
    out.mkdir(parents=True,exist_ok=True)
    with TemporaryDirectory() as td:
        result=far.write(Path(td),original,np.vstack([tris,t2]),np.vstack([atlas,u2]),sections=np.r_[np.zeros(len(tris),int),id2])
        dest=out/far.k/far.name
        normals=repair(Path(td)/far.k/far.name,dest,low=True)
        result.update(after_sha=digest(dest),delta_bytes=dest.stat().st_size-far.f.stat().st_size)
    return {far.name:result,'cross_topology':diagnostic,'details_topology':detail,'shading':normals}
