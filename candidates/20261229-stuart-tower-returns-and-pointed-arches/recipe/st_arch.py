"""Restore the stone intrados and spandrel triangles from the measured, shared near texture."""
from geo import *
from surface import Asset
from plane_clip import chart
K=key('StuartHall')
def raw(d,l,s=''):
    return Asset(d/'staged',d/'cache',K,j(d/'index.json')[K]['base'],l,s)
def local_group(m,w,k):
    v=w.tri[w.groups[k]];n=normal(v)[0];n[abs(n)<.00001]=0.
    y=chart(v,n)[:,0];lo,hi=bounds(v);c=(lo+hi)/2
    b=m.tri-c
    h=b@n;ds=b@y
    r=np.ptp(v@y)*.5
    z=m.tri[:,:,2]
    above=21.0 if r>3 else 19.8
    keep=(abs(ds).max(1)<r+.002)&(h.min(1)>-.0201)&(h.max(1)<.3201)&(z.min(1)>above-.0001)&(z.max(1)<24.99)
    side=keep&(h.min(1)<-.0195)&(h.max(1)>.3195)
    return np.flatnonzero(side),np.flatnonzero(keep&~side),h,ds,z
def rings(m,w,k):
    side,base,h,v,z=local_group(m,w,k)
    ramp=base[np.abs(h[base]-.32).max(1)<.00008]
    return np.r_[side,ramp]
