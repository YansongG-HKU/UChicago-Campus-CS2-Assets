from social_panes import *
def nearest_vertex_delta(t,env):
    # For each vertex, check both projections onto triangles and their
    # clamped edge projections. All directions in world metres.
    p=np.unique(t.reshape(-1,3),axis=0)
    best=(1e6,None)
    def consider(d,mask=None):
        nonlocal best
        q=(d*d).sum(2)
        if mask is not None:q[~mask]=np.inf
        i,j=np.unravel_index(np.argmin(q),q.shape)
        if q[i,j]<best[0]:best=q[i,j],d[i,j]
    for m in np.array_split(env,1+len(env)//450):
        t0=m[:,0];q=p[:,None,:]-t0[None]
        n=normal(m)
        d=(q*n).sum(2)[...,None]*n
        target=p[:,None,:]-d
        good=np.ones(q.shape[:2],bool)
        for j in range(3):
            x=m[:,j];e=m[:,(j+1)%3]-x
            u=p[:,None,:]-x
            v=np.clip((u*e).sum(2)/(e*e).sum(1),0.,1.)
            consider(u-e*v[...,None])
            good&=(np.cross(e,target-x)*n).sum(2)>=-1.e-13
        consider(d,good)
    return best[1]
def tracery(p,wall,wl,wh):
    lo,hi=bounds(p)
    env=wall[(wl<hi+.6).all(1)&(wh>lo-.6).all(1)]
    if lo[2]>9 and lo[1]>11.95:
        env=env[env[:,:,1].min(1)>11.821]
    c=nearest_vertex_delta(p,env)
    # Only take the reverse candidate where a corner of the fixed wall is
    # closest to an edge of the ornament. Retain a tiny numerical clearance.
    oth=-nearest_vertex_delta(env,p)
    if np.linalg.norm(oth)<np.linalg.norm(c):c=oth
    size=np.linalg.norm(c)
    assert size<.53 and size>.0003
    return c/size,float(size)
