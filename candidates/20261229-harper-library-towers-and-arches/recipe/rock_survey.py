"""Compare common local contact stations and first returns over the belfry, aisle and entrances."""
from base_footprint import *
from ortho import project,raster
def contact(m):
    t=m.tri
    plane=(m.n[:,2]<-.999)&(t[:,:,2].max(1)<.04)
    assert plane.any()
    floor=sh.union_all(sh.polygons(t[plane,:,:2]),grid_size=.00001)
    return floor
def shoot(m,p,d,limit=.00002,cut=None):
    ids,h,w=m.cast(p,np.broadcast_to(d,p.shape))
    live=ids>=0;z=p[:,2]+d[2]*h
    expected=live&(np.abs(z)<limit)if cut is None else live&(z>=cut[0])&(z<=cut[1])
    return dict(n=len(p),miss=int((~live).sum()),off_target=int((live&~expected).sum()),wrong_orientation=int((m.n[ids[live]]@d>-.005).sum()),
           low=float(z[live].min()) if live.any() else None,high=float(z[live].max()) if live.any() else None,p05_p50_p95_m=np.percentile(z[live],[5,50,95]).round(7).tolist() if live.any() else [])
def span(lo,hi,count):
    return lo+(hi-lo)*(np.arange(count)+.5)/count
def xy(x,X,y,Y,z=68,n=59,m=61):
    a,b=np.meshgrid(span(x,X,n),span(y,Y,m))
    return np.c_[a.ravel(),b.ravel(),np.full(a.size,z)]
def samples(m,where,ref):
    base=contact(m)
    d=[0.,0.,-1.]
    tests=dict(tower_cap=shoot(m,xy(5.7,11.5,14.1,22.9),d,cut=(61.3,62.25)),
       south_approach_from_sky=shoot(m,xy(-7.98,.25,-40.08,-39.06),d,cut=(.14,.9)),
       south_step_treads=shoot(m,xy(-7.98,.25,-40.08,-39.06,z=1.25),d,cut=(.14,.9)),
       east_aisle=shoot(m,xy(5.65,6.78,-28.62,9.28),d,cut=(5.5,7.5)),
       main_roof=shoot(m,xy(-11.48,2.3,-36.3,10.1,n=103,m=179),d,cut=(28.25,34.5)),
       belfry_parapet=shoot(m,xy(5.65,11.32,12.47,12.71),d,cut=(61.85,61.95)),
       north_posts=[shoot(m,xy(x,x+1.1,36.81,37.41),d,cut=(6.65,27.4))for x in [-13.17,4.08]])
    return dict(footprint_area_m2=round(base.area,6),footprint_common_fraction=round((base&ref).area/ref.area,7),
        common_grade=shoot(m,where,[0.,0.,1.]),sample_regions=tests)
def vertical(items,N):
    grid,step,o=project([(a.p,a.t) for a in items],0,90,N)
    z=[raster(v,a.t,N)[0]for a,v in zip(items,grid)]
    def compare(a,b):
        common=(a>2)&(b>2);c=abs(a[common]-b[common]);change=(a>2)^(b>2)
        return dict(high_return_m2=round(float((c>1.).sum()*step**2),4),footprint_change_m2=round(float(change.sum()*step**2),4),
           common_m2=round(float(common.sum()*step**2),4),abs_height_integral_m3=round(float(c.astype('f8').sum()*step**2),4))
    return dict(resolution=N,spacing=step,before=compare(z[0],z[1]),after=compare(z[2],z[3]))
