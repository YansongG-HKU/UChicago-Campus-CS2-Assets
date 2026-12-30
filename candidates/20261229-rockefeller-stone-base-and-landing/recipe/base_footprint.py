"""Match the existing lower closed footprint without moving any pavement tops."""
from geo import *
from scipy.spatial import cKDTree
from building_parts import planar,soup
from components import topology
from precision import orient
import shapely as sh
A=key('HarperMemorialLibrary');B=key('RockefellerChapel')
def low(a,k):
    z=a.tri[:,:,2];cut=.0652 if k==A else .0352
    old=(z.max(1)<=cut)&(normal(a.tri)[:,2]<-.999)
    on=(a.p[:,2]<=cut)
    e=on[a.t].any(1)&~old
    return on,e,old
def base(a,k,p):
    on,edge,old=low(a,k)
    t=p[a.t];points=np.unique(p[p[:,2]<.0001,:2],axis=0)
    base=t[old,:,:2]
    w=sh.union_all(sh.polygons(base),grid_size=.00001)
    union=w.simplify(.00012)
    pieces=sh.get_parts(sh.constrained_delaunay_triangles(union))
    T=planar([sh.get_coordinates(m)[:3]for m in pieces],0.,2,-1.)
    dist,ind=cKDTree(points).query(T[:,:,:2])
    near=dist<.00002;T[near,:2]=points[ind[near]]
    # Retain measured line intersections at the wing and buttress junctions.
    final=sh.union_all(sh.polygons(T[:,:,:2]));delta=(w^final).area
    assert (normal(T)[:,2]<-.999999).all()and delta<.003,(k,delta)
    box=np.ptp(T,(0,1))[:2]
    Q=(T[:,:,:2]-T[:,:,:2].min((0,1)))/(box+.04)*[.476,-.44]+[.008,.451]
    for f in ('f4','f2'):assert (orient(Q.astype(f).astype('f8'))>2e-9).all()
    return T,Q,dict(original_faces=int(old.sum()),replaced=len(T),old_area_m2=float(sum(sh.area(sh.polygons(base)))),area_m2=final.area,
        symmetric_difference_m2=delta,pre_union_m2=w.area)
