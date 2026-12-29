"""Window perimeter and projection directly against the original backing and the two staircase piers."""
from base_footprint import *
from surface import Asset
from rock_mounts import wire,faces_from
from visibility import Wgrid
def windows(d,l):return Asset(d/'staged',d/'cache',A,j(d/'index.json')[A]['base'],l,'_Win')
def original(a,w):
    b=soup(a.tri)
    i=np.arange(len(a.t)-len(w.t),len(a.t))
    assert np.max(abs(w.tri-a.tri[i]-normal(w.tri)[:,None,:]*.006))<.000007
    assert np.all((normal(w.tri)*normal(a.tri[i])).sum(1)>.99999)
    return i
def singles(a):
    return {int(k):s for k,s in sorted(a.groups.items())if np.ptp(a.tri[s],axis=(0,1)).min()<.00012}
