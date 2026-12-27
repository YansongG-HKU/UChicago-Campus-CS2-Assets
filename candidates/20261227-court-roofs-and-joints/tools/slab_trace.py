"""Recover underside sheets from the same-position downward faces of the real mid and near tiers."""
from shell_parts import *
import shapely
def source(m,z=0.,eps=.0002):
    p,t=m;tri=p[t]
    sel=np.max(abs(tri[:,:,2]-z),1)<eps
    tri=tri[sel]
    if len(tri):tri=tri[normal(tri)[:,2]<-.9999]
    if not len(tri):return shapely.Polygon()
    return shapely.union_all(shapely.polygons(tri[:,:,:2]),grid_size=.0001).buffer(0)
def simplify(area,tol,loss=0.):
    if loss:
        pieces=[p for p in shapely.get_parts(area) if p.area>=loss]
        area=shapely.union_all(pieces)
    shape=area.simplify(tol,preserve_topology=True)
    assert shape.is_valid
    return shape
def sheet(shape,z=0.):
    faces=[]
    for g in shapely.get_parts(shape):
        if g.area<1.e-6:continue
        for f in shapely.get_parts(shapely.constrained_delaunay_triangles(g)):
            if f.area<=1.e-7:continue
            tri=footprint_ring(shapely.get_coordinates(f)[:3],z)
            faces.append(tri if normal(tri[None])[0,2]<0 else tri[::-1])
    assert faces
    return tris([np.array(faces)])
def stats(cur,ref):
    return dict(parts=len(shapely.get_parts(cur)),area_m2=round(cur.area,5),missing_m2=round(ref.difference(cur).area,5),
                extra_m2=round(cur.difference(ref).area,5),max_boundary_m=None if cur.is_empty else round(shapely.hausdorff_distance(ref.boundary,cur.boundary),5))
def restore(ms,tol=.1,z=0.,loss=0.):
    near,mid,far=[source(m,z)for m in ms]
    ref=near.intersection(mid)
    assert ref.area>0.0 and ref.area>.95*mid.area,(ref.area,mid.area)
    target=simplify(ref,tol,loss)
    new=sheet(target,z)
    return new,dict(z_m=z,near_m2=near.area,middle_m2=mid.area,reference_m2=ref.area,old=stats(far,ref),restored=stats(target,ref),
            max_simplification_m=tol,faces=len(new[1]))
