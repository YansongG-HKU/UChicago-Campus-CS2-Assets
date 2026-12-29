"""Resolve shared eaves at the old roof seat, without moving the visible slopes or opening the interior."""
from free_tile import *
def underside(a,no):
    ids=a.groups[no]
    take=ids[normal(a.tri[ids])[:,2]<-.99999];assert len(take)==2
    t=a.tri[take].reshape(-1,3)
    lo,hi=bounds(t)
    area=(hi[0]-lo[0])*(hi[1]-lo[1])
    domain=sh.union_all(sh.polygons(a.tri[take,:,:2]))
    assert abs(domain.area-area)<.000002
    return take,sh.box(*lo[:2],*hi[:2])
def match(a):
    T=[];Q=[];drop=[];notes=[]
    # At three junctions the horizontal panels occupy the same band.
    # Keep the larger panel, and on the secondary strip map the exact
    # remainder using its own original affine frame.
    for i,j in [(32,17),(47,17),(77,17),(42,22),(57,27)]:
        ids,shape=underside(a,i)
        ix,keep=underside(a,j)
        assert abs(a.tri[ids,:,2].mean()-a.tri[ix,:,2].mean())<.00001
        used=shape.difference(keep)
        pts=sh.get_coordinates(sh.orient_polygons(sh.get_parts(sh.constrained_delaunay_triangles(used)),
                 exterior_cw=True)).reshape(-1,4,2)[:,:3]
        assert abs(sh.union_all(sh.polygons(pts)).area-used.area)<1.e-7
        t=a.tri[ids].reshape(-1,3)
        both=np.c_[t[:,2],a.q[ids].reshape(-1,2)]
        R=np.c_[t[:,:2],np.ones(6)]
        B=np.linalg.lstsq(R,both,rcond=None)[0]
        assert abs(R@B-both).max()<.000001
        fit=np.concatenate([pts,np.ones((*pts.shape[:2],1))],axis=2)@B
        tri=np.concatenate([pts,fit[:,:,:1]],axis=2)
        assert normal(tri)[:,2].max()<-.99999
        T.append(tri);Q.append(fit[:,:,1:]);drop.extend(ids.tolist())
        notes.append(dict(source=ids.tolist(),keep=ix.tolist(),area_m2=float(shape.area-used.area),added=len(tri)))
    # The old walls continued 60 mm past the opaque soffit, sharing the
    # outward plane of the gable. End the walls at the existing roof seat.
    hosts=[17,32,47,77]
    deck=sh.union_all([underside(a,no)[1] for no in hosts]).buffer(.00002)
    ids=a.groups[0];ids=ids[abs(a.tri[ids,:,2].max(1)-9.6)<.00002]
    t=a.tri[ids].copy();q=a.q[ids].copy()
    flat=t.reshape(-1,3)
    high=flat[:,2]>9.59
    assert sh.covers(deck,sh.MultiPoint(flat[high,:2]))
    pts=flat[high]
    target=[]
    for pt in pts:
        # Read the nearest original soffit at that exact XY location.
        values=[]
        for no in hosts:
            ids0,polygon=underside(a,no)
            if polygon.distance(sh.Point(pt[:2]))>.00002:continue
            below=a.tri[ids0].reshape(-1,3)
            lower=below[below[:,1].argmin()];upper=below[below[:,1].argmax()]
            f=np.clip((pt[1]-lower[1])/(upper[1]-lower[1]),0.,1.)
            if f<.000001:f=0.
            if f>.999999:f=1.
            values.append(lower[2]+f*(upper[2]-lower[2]))
        target.append(min(values))
    target=np.array(target)
    delta=pts[:,2]-target
    assert abs(delta-.06).max()<.000006
    # Fit the wall vertices in the same local coordinates as the FBX.
    # Reuse exact UV loop order and tangents from the two wall axes.
    flat[high,2]=target
    assert (normal(t)*normal(a.tri[ids])).sum(1).min()>.99999
    T.append(t);Q.append(q);drop.extend(ids.tolist())
    # Share the exact exported lintel endpoints on the west gable. A
    # long unsplit edge creates sub-micron coplanar slivers in Blender.
    idx=np.where(ids==440)[0].item()
    west=t[idx][t[idx,:,2]>9.]
    A,B=a.tri[17,0],a.tri[17,2]
    apex=a.tri[17,1]
    assert A[1]<B[1] and apex[2]>14. and len(west)==2,(A,B,apex)
    v=np.vstack([A,west[np.argsort(west[:,1])],B])
    assert np.min(np.diff(v[:,1]))>.12
    tr=np.array([[x,apex,y]for x,y in zip(v,v[1:])])
    s=(v[:,1]-A[1])/(B[1]-A[1])
    from_top=(1.-s[:,None])*a.q[17,0]+s[:,None]*a.q[17,2]
    qt=np.array([[x,a.q[17,1],y] for x,y in zip(from_top,from_top[1:])])
    assert abs(((1-s[:,None])*A+s[:,None]*B)-v).max()<.000005
    # The lower rear corner of that gable is inside the perpendicular
    # wing. Clip just the triangular wedge up to the exact wall end station.
    # Its outer vertex touches the soffit. It has no exposed surface.
    from scipy.spatial import ConvexHull
    frac=(v[1,1]-v[0,1])/(apex[1]-v[0,1])
    foot=A+frac*(apex-A)
    hull=ConvexHull(a.tri[a.groups[32]].reshape(-1,3)).equations
    cut=np.array([A,foot,v[1]])
    signed=cut@hull[:,:3].T+hull[:,3]
    assert signed.max()<1.e-7 and signed.mean(0).max()<-.02, signed.max()
    tr[0,0]=foot
    qt[0,0]=(1.-frac)*a.q[17,0]+frac*a.q[17,1]
    notes.append(dict(source=[17],keep=[32],cut_m=cut.tolist(),interior_mm=-float(signed.mean(0).max()*1000.)))
    drop.append(17);T.append(tr);Q.append(qt)
    return drop,np.vstack(T),np.vstack(Q),dict(cuts=notes,wall=ids.tolist(),lowered_mm=np.round([delta.min()*1000.,delta.max()*1000.],6).tolist())
