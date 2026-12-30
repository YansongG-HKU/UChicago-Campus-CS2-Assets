"""Prove a requested face list lies in convex, closed, opaque hosts before budgeting it."""
from free_tile import *
from scipy.spatial import ConvexHull
from surface import topology
def covered(a,host,ix,alpha,contact=False):
    g=a.groups[host]
    t=a.tri[g]
    p=a.tri[ix]
    # Check a true solid; its convex envelope alone is insufficient.
    normals=normal(t)
    assert not any(topology(t.reshape(-1,3),np.arange(t.size//3).reshape(-1,3),.00001).values())
    hull=ConvexHull(t.reshape(-1,3))
    assert np.max(t.reshape(-1,3)@normals.T-(t[:,0]*normals).sum(1))<1.e-6
    volume=np.sum((t[:,0]*np.cross(t[:,1],t[:,2])).sum(1))/6.
    assert abs(volume-hull.volume)<1.e-5
    r=hull.equations
    clearance=-(p@r[:,:3].T+r[:,3]).max(2)
    if contact:
        # Ridge termination. One corner may sit on the host, but no
        # positive-area portion of the triangle may remain outside.
        assert clearance.min()>=-1.e-10 and np.sort(clearance)[:,1].min()>.04
    else:assert clearance.min()>.001
    # The filter footprint at nominal resolution lies inside the convex
    # sum of the UV triangle with a one-pixel-sided bilinear neighbourhood.
    min_a=255
    if alpha is not None:
        S=alpha.shape[0]
        for dtype in ('f4','f2'):
            for poly in a.q[g].astype(dtype).astype('f8')*S:
                x,y=np.floor(poly.min(0)-1.).astype(int)
                X,Y=np.ceil(poly.max(0)+1.).astype(int)
                j,i=np.mgrid[y:Y,x:X]
                z=alpha[::-1][j%S,i%S]
                if z.min()==255:continue
                support=(poly[:,None]+np.array([[-1.,-1.],[1.,-1.],[1.,1.],[-1.,1.]])).reshape(-1,2)
                mask=sh.intersects_xy(sh.MultiPoint(support).convex_hull,i+.5,j+.5)
                min_a=min(min_a,int(z[mask].min()))
    assert min_a>127,(host,min_a)
    return dict(host=int(host),removed=list(map(int,ix)),min_clearance_mm=round(float(clearance.min()*1000),8),
         centroid_min_clearance_mm=round(float(clearance.mean(1).min()*1000.),6),min_alpha=min_a,
         signed_volume_m3=round(float(volume),8),ridge_contact_permitted=contact)
