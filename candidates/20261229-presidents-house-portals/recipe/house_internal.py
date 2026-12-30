"""Remove the two sides of matched internal interfaces, carrying each survivor's own affine UV."""
from plane_clip import *
from planeaudit import test
def shared(a,dropped):
    m=to_mesh(a.tri)
    pairs=test(m)['opposed']
    avoid=set(map(int,dropped))
    # Restrict to cardinal junctions between full walls and their supported solids.
    T=a.tri.round(4);planes={}
    for area,x,y in pairs['pairs']:
        if x in avoid or y in avoid:continue
        ax=int(abs(m.n[x]).argmax())
        if abs(m.n[x,ax])<.99999999 or abs(m.n[y,ax])<.99999999:continue
        z=T[x,0,ax]
        if np.ptp(T[[x,y],:,ax])>0:continue
        key=ax,float(z)
        if key not in [(0,-7.6),(2,17.5),(2,10.3),(2,14.1),(2,13.6),(2,7.),(0,6.4),(1,8.5)]:continue
        b=planes.setdefault(key,[set(),set()])
        b[int(m.n[x,ax]>0)].add(x)
        b[int(m.n[y,ax]>0)].add(y)
    refs=[];t=[];q=[];stats=[]
    for (ax,z),(u,v) in sorted(planes.items()):
        coords=np.delete(a.tri if z==17.5 else T,ax,axis=2).round(6)
        clipped=[]
        def shape(r):
            return sh.union_all(sh.polygons(coords[sorted(r)]),grid_size=.000001).simplify(.000001)
        cut=shape(u).intersection(shape(v)).simplify(.000001)
        if cut.area<.005:continue
        for s in [u,v]:
            removed=0.
            for i in sorted(s):
                tri=coords[i]
                p=sh.Polygon(tri)
                w=sh.difference(p,cut,grid_size=.000001)
                if p.area-w.area<.000003:continue
                if z==17.5:w=w.simplify(.000004)
                f=triangulate(w)
                assert abs(sh.area(sh.polygons(f)).sum()-w.area)<1.e-6
                if len(f):
                    c=np.c_[tri,np.ones(3)]
                    L=np.concatenate([f,np.ones((*f.shape[:2],1))],2)@np.linalg.inv(c)
                    L[np.abs(L)<.0000001]=0.
                    if np.linalg.det(c)<0:L=L[:,::-1]
                    p0=L@a.tri[i];q0=L@a.q[i]
                    assert (normal(p0)@m.n[i]>.999999).all()
                    assert not unsafe(q0).any(),(ax,z,i,q0)
                    t.append(p0);q.append(q0)
                removed+=p.area-w.area
                refs.append(i)
            clipped.append(removed)
        assert np.max(np.abs(np.asarray(clipped)-cut.area))<.00001,(ax,z,cut.area,clipped)
        stats.append(dict(axis=ax,station_m=z,matched_area_m2=cut.area,removed_m2=clipped))
    assert len(refs)==len(set(refs))
    return refs,np.vstack(t),np.vstack(q),stats
