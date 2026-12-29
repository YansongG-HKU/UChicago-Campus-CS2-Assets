"""Reconcile the hipped roof, two stairs and paired arches from the existing local stations."""
from geo import *
from building_parts import solid,soup
from surface import topology
from planeaudit import test
import shapely as sh
import manifold3d as ma
K='Chicago/PresidentsHouse'
def prism(poly,z,Z,ax=2):
    t=solid(poly,z,Z,ax)
    p,i=np.unique(t.reshape(-1,3),axis=0,return_inverse=True)
    h=ma.Manifold(ma.Mesh64(vert_properties=p,tri_verts=i.reshape(-1,3).astype('uint64')))
    assert h.volume()>0
    return h
def block(lo,hi):
    assert (np.array(hi)>lo).all()
    return ma.Manifold.cube(np.array(hi)-lo).translate(lo)
def hull(v):
    u=ma.Manifold.hull_points(np.asarray(v,'f8').reshape(-1,3))
    assert u.volume()>0
    return u
def extract(m):
    r=m.to_mesh64();p=np.asarray(r.vert_properties)[:,:3]
    return p[np.asarray(r.tri_verts)]
def unite(objects,eps=.00001):
    return ma.Manifold.batch_boolean(objects,ma.OpType.Add).as_original().simplify(eps)
def stairs(a,id,ax):
    g=a.group(id)
    t=a.tri[g].round(4)
    n=normal(t);up=t[n[:,2]>.9999]
    x=(1-ax);r=[]
    for h in np.unique(up[:,:,2]):
        q=up[up[:,0,2]==h]
        assert len(q)==2 and np.ptp(q[:,:,ax])>.1
        lo,hi=bounds(q)
        r.append((float(lo[x]),float(hi[x]),float(h)))
    assert len(r)==len(g)//12
    assert np.allclose([q[0]for q in r],np.arange(len(r))*.3+r[0][0])
    p=[[r[0][0],0.]]
    for i,(d,w,h)in enumerate(r):
        p.extend([[d,h],[r[i+1][0] if i+1<len(r)else w,h]])
    p.append([r[-1][1],0.])
    if ax==1:p=np.array(p)[:,::-1]
    return prism(p,float(lo[ax]),float(hi[ax]),ax)
def profile(m,ids,ax,tol):
    g=np.concatenate([m.group(i)for i in ids])
    t=m.tri[g].round(4)
    poly=sh.MultiPoint(np.delete(t,ax,axis=2).reshape(-1,2)).convex_hull
    x,z,X,Z=poly.bounds;mid=(x+X)/2
    # Mirror one half of each symmetric arch to prevent one skewed jamb from simplification.
    coords=sh.get_coordinates(poly)
    top=coords[(coords[:,1]>z+.1)&(coords[:,0]<=mid+.0001)]
    h=top[:,1].min()
    line=sh.LineString(np.vstack([top[top[:,0].argsort()], [mid,Z]])).simplify(tol)
    R=sh.get_coordinates(line)
    if abs(R[-1,0]-mid)<.025:R[-1]=[mid,Z]
    w=np.vstack([[x,z],R,np.array([2*mid,0.])-R[-2::-1]*[1.,-1.],[X,z]])
    assert sh.Polygon(w).is_valid and abs(sh.Polygon(w).hausdorff_distance(poly))<tol+.006
    return w,float(t[:,:,ax].min())
