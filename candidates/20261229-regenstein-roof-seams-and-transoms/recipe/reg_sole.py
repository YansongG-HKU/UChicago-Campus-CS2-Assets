from reg_ledge import *
from reg_pockets import notches
def foot(t):
    n=normal(t);z=t[:,:,2]
    walls=np.flatnonzero((np.abs(n[:,2])<.001)&(np.abs(z.min(1))<.0001)&(np.abs(z.max(1)-.38)<.0002))
    ii=walls[np.median(z[walls],axis=1)<.0001]
    zorder=np.argsort(z[ii],axis=1)[:,:2]
    edge=t[ii[:,None],zorder,:2]
    return walls,edge
def ring(t):
    walls,p=foot(t)
    # A few strips are split in height where a raised platform crosses the south wall.
    v=sh.orient_polygons(sh.union_all([a for h,a in plan(t)]))
    lines=sh.linestrings(p)
    q=sh.union_all([sh.boundary(v),*lines],grid_size=.0001)
    cells=sh.get_parts(sh.polygonize(sh.get_parts(q)))
    area=sh.set_precision(sh.union_all(cells,grid_size=.0001),0)
    coords=np.array(area.simplify(.00015).exterior.coords)
    from scipy.spatial import cKDTree
    x=p.reshape(-1,2)
    D,J=cKDTree(x).query(coords)
    print('points',len(coords),sum(D>.0002),D.max())
    matches=x[J];tree=sh.STRtree(lines)
    for j in np.flatnonzero(D>.00015):
        pt=sh.Point(coords[j]);I=tree.query(pt,predicate="dwithin",distance=.00025);v=[sh.intersection(lines[u],lines[v])for u in I for v in I if u<v];pt0=min((q for q in v if q.geom_type=="Point" and not q.is_empty),key=lambda q:q.distance(pt),default=pt)
        assert pt.distance(pt0)<.0002
        matches[j]=pt0.coords[0]
    holes=notches(t,cells)
    assert len(holes)==12 and sum(v.area for v in holes)<1.8
    m=sh.Polygon(matches,[np.asarray(r.simplify(.00018).exterior.coords) for r in holes])
    assert m.is_valid and abs(m.area-9594.593)<.002
    stairs=sh.box(8.9,-21.0375,28.2,-20.3475)
    plate=sh.difference(m,stairs)
    return plate
def sole(d,l):
    a=asset(d,R,l);b=asset(d,R,0)
    shape=ring(b.tri)
    t=a.tri;n=normal(t)
    ids=np.flatnonzero((n[:,2]<-.999)&(t[:,:,2].max(1)<.0001))
    ids=max(np.split(ids,np.flatnonzero(np.diff(ids)>1)+1),key=len)
    p=tri(shape,0.,False)
    z=t[ids];old=sh.union_all(sh.polygons(z[:,:,:2]))
    print('foot',len(ids),len(p),old.area,shape.area, (shape-old).area,(old-shape).area)
    return ids,p
