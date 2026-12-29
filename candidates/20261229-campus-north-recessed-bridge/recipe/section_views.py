"""Test whether each proposed window trim sample remains behind a FRONT-facing opaque body surface.
Ignore all window and glass overlays. Optionally reject any body surface with a filtered alpha hole."""
from visibility_street import Wgrid,directions
from geo import *
from palette import sample
def traced(m,p,d,alpha=None,limit=150.):
    pending=np.arange(len(p))
    h=np.zeros(len(p));look=np.broadcast_to(d,p.shape)
    clear=np.ones(len(p),bool);dropped=0
    for _ in range(48):
        if not len(pending):break
        t=h[pending]+.000009
        i,a,b=m.cast(p[pending]+t[:,None]*d,look[pending])
        dist=t+a
        live=(i>=0)&(dist<limit)
        good=live&((m.n[i]@d)>.00001)
        if alpha is not None and good.any():
            j=np.flatnonzero(good)
            uv=m.sample(i[j],b[j])
            vals=sample(alpha[:,:,None],uv,'Normal')[:,0]
            bad=j[vals<=127.5];good[bad]=False
            dropped+=len(bad)
        clear[pending[good]]=False
        h[pending[live]]=dist[live]
        pending=pending[live&~good]
    return clear,h,dropped
def angular(m,pieces,n,alpha=None,density=7,num=18):
    p=(Wgrid(density)@pieces).reshape(-1,3)
    arrays=[alpha]
    if alpha is not None:
        for size in (2,4):
            arrays.append(np.rint(alpha.reshape(len(alpha)//size,size,len(alpha)//size,size).mean((1,3))).astype('u1'))
    worst=lost=count=dropped=0;sample0=None
    for eye in np.vstack([n,directions(num)]):
        if n@eye<.00001:continue
        for alpha0 in arrays:
            valid,d0,num_drop=traced(m,p,eye,alpha0)
            dropped+=num_drop
            a=int(valid.sum());count+=len(p)
            lost+=a;worst=max(worst,a)
            if a and sample0 is None:sample0=[p[valid][0].round(7).tolist(),eye.round(7).tolist()]
    return dict(samples=len(p),count=count,escaped=lost,worst=worst,masked_retries=dropped,example=sample0)
