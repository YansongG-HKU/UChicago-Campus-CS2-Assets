"""Trace outward to positive oriented surfaces, including through any flipped or intervening faces."""
from geo import *
from visibility_street import directions
from visibility import Wgrid
def through(m,p,d,limit=145.):
    h=np.zeros(len(p))
    ids=np.arange(len(p));escaped=[];repeats=0;depth=0.
    for _ in range(48):
        if not len(ids):break
        o=h[ids]+.000008
        f,x,_=m.cast(p[ids]+o[:,None]*d,np.broadcast_to(d,(len(ids),3)))
        x+=o
        hit=(f>=0)&(x<limit)
        if (~hit).any():escaped.extend(ids[~hit].tolist())
        front=hit&(m.n[f]@d>1e-5)
        depth=max(depth,x[front].max(initial=0.))
        more=hit&~front
        ids=ids[more]
        h[ids]=x[more];repeats+=len(ids)
    # At glancing incidence a float ray can strike the same edge repeatedly.
    # Resolve these directly against all forward-facing triangles in double.
    if len(ids):
        from physical_exposure import trace
        front=m.n@d>1.e-5
        a=m.tri[front]
        lo=a.min(1);hi=a.max(1)
        for idx in ids:
            u=p[idx];v=p[idx]+limit*d
            keep=((hi>=np.minimum(u,v))&(lo<=np.maximum(u,v))).all(1)
            f,h0=trace(a[keep],u,d)
            if f is None or h0>=limit:escaped.append(int(idx))
            else:depth=max(depth,h0)
    return escaped,repeats,len(ids),depth
def opaque(m,pieces,n,density=7,num=18,limit=145.):
    p=(Wgrid(density)@pieces).reshape(-1,3);L=0.;stat=np.zeros(4,'i8');worst=0
    for d in np.vstack([n,directions(num)]):
        if n@d<.00001:continue
        lost,t,u,x=through(m,p,d,limit)
        stat+=np.array([len(p),len(lost),t,u])
        L=max(L,x);worst=max(worst,len(lost))
    return dict(zip(('count','escaped','recasts','double_rechecks'),map(int,stat)),longest_m=round(float(L),6),worst=worst)
