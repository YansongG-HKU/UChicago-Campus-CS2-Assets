from reg_sole import *
def findends(t):
    z=t[:,:,2];w=np.ptp(t[:,:,:2],1)
    mask=(abs(z.min(1))<.0001)&(abs(z.max(1)-.38)<.0001)&(w.min(1)>.01)
    a=t[mask];n=normal(a)
    use=(abs(n[:,2])<.0001)&(np.median(a[:,:,2],axis=1)<.0001)
    a=a[use];n=n[use]
    ring=sh.union_all([p for h,p in plan(t)]).exterior
    ends=[]
    for v,u in zip(a,n):
        side=np.argmax(np.ptp(v[:,:2],0))
        xy=v[:,:2]
        sign=np.sign(u[side])
        back=xy[(xy[:,side]*sign).argmin()]
        if ring.distance(sh.Point(back))>.001:
            side=1-side
            sign=np.sign(u[side])
            back=xy[(xy[:,side]*sign).argmin()]
        vec=np.zeros(2);vec[side]=sign
        x=back-.0135*vec-.0032*u[:2]
        y=back.copy()
        q=(y-x)[[1,0]]*[1,-1]
        if u[:2]@q<0:x,y=y,x
        ends.append((back,vec,x,y))
    return ends
def fin(t):
    deck=plan(t)
    p=sh.union_all([a for _,a in deck])
    ends=findends(t);walls=[];lost=[]
    for b,n,x,y in ends:
        r=b-.009*n
        H=max([h for h,p in deck if sh.contains_xy(p,*r)],default=0)
        if not H or p.exterior.distance(sh.Point(b))>.001:lost.append([*b,*n,H]);continue
        start=3.2 if abs(b[1]+20.386)<.0001 and any(L<b[0]<R for L,R in DOORS) else .38
        walls.append(quad(x,y,start,H))
    assert len(ends)==len(walls)==398 and not lost
    return np.vstack(walls)
def flush(t,reference):
    # Preserve the common vertical station where each rib joins its reveal.
    # The source has a sub-0.04 mm pitch along the old baked FBX Y axis.
    from scipy.spatial import cKDTree
    base=np.array([b for b,n,x,y in findends(reference)])
    d,i=cKDTree(base).query(t[:,:,:2])
    ok=d<.000042
    g=normal(t)
    t[:,:,:2][ok]=base[i[ok]]
    q=normal(t)
    assert np.all((q*g).sum(1)>.99985)
    return ok.any(1),dict(points=int(ok.sum()),peak_mm=float(d[ok].max()*1000.))
