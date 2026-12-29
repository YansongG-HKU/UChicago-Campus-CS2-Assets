"""Replace only downward-facing shoes at zero. Conform the outline to native vertices."""
from rk_bottom import R,E,both,outline,ground,floor
from geo import *
from building_parts import soup
from scipy.spatial import cKDTree
import shapely as sh
from precision import orient
def align(t,p):
    # Prefer the exact station of the target shell at each plan corner.
    q=p[abs(p[:,2])<.00004]
    q=np.unique(q,axis=0)
    h,i=cKDTree(q[:,:2]).query(t[:,:,:2].reshape(-1,2))
    assert h.max()<.00012,(float(h.max()),t.reshape(-1,3)[h.argmax()])
    new=q[i].reshape(-1,3,3)
    assert (normal(new)[:,2]<-.9999).all()
    return new
def corner_return(a):
    # Three older corner inserts are completely covered by later full
    # height reveals. Compare to those larger planes, not the normal of
    # the smaller 1.6 m insert, which is tilted by 3.6 microradians.
    drop=[];info=[]
    for s,t in [([32768,63145],[66418,66419]),([32828,63162],[66445,66446]),([34260,64378],[66378,66379])]:
        u=a.tri[s];v=a.tri[t]
        assert ((normal(u)*normal(v)).sum(1)>.99999999).all()
        assert abs(v[:,:,1]-v[0,0,1]).max()<.000002
        sep=float(abs(u[:,:,1]-v[0,0,1]).max())
        assert sep<.000009
        A,B=[sh.union_all(sh.polygons(w[:,:,[0,2]]))for w in (u,v)]
        assert abs(A.area-.96)<.00001 and not A.difference(B.buffer(.000003)).area
        info.append(dict(retired=s,owner=t,projected_m2=A.area,depth_m=sep))
        drop.extend(s)
    return drop,info
def rebuild(d,k,out):
    whole=outline(d,k)
    for l in (0,1):
        a=asset(d,k,l);old,g=ground(a)
        assert abs((whole&g).area-g.area)<.0003
        # Leave all original perimeter and staircase UVs intact. Cap only
        # the closed, roofed cells inside that outline. Conform the outer stations of each bay to the
        # zero-level outline without adding collinear subdivisions.
        trace=sh.union_all(sh.polygons(a.tri[old,:,:2]),grid_size=.0001)
        poly=sh.difference(whole,trace,grid_size=.0001).simplify(.00013)
        T=align(floor(poly),a.p)
        src=sh.union_all(sh.polygons(T[:,:,:2]))
        err=float((src^poly).area);assert err<.001
        Q=(T[:,:,[0,1]]*[1,-1]+[29,24])*.004+[.006,.015]
        assert Q.min()>.001 and Q[:,:,0].max()<.249 and Q[:,:,1].max()<.49
        for dt in ['f4','f2']:
            assert np.min(orient(Q.astype(dt).astype('f8')))>2.e-9
        remove=[];meta=[]
        if k==E and not l:remove,meta=corner_return(a)
        stat=a.write(out/'edits',remove,T,Q,flat(T),eps=1.e-9)
        savej(out/'records'/(k+str(l)+'.json'),dict(corners=meta,contact_before_m2=g.area,plan_area_m2=poly.area,
                 old_faces=len(old),added_faces=len(T),drift_m2=err,ops=stat))
        print(k,l,len(old),len(T),len(remove),stat['before_topology'],stat['after_topology'],flush=True)
if __name__=='__main__':
 for k in both:rebuild(P(sys.argv[1]),k,P(sys.argv[2]))
