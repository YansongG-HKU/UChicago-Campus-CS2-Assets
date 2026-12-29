"""Restore the actual rear seat of the eight belfry buttresses."""
from base_footprint import *
def select(a,l):
    return [13209,13263,14380,14434,15551,15605,16722,16776]if l else [22033,22087,24128,24182,26223,26277,28318,28372]
def backs(a,p,l):
    tower=a.tri[a.groups[(19603,11791)[l]]]
    assert np.max(abs(np.r_[*bounds(tower)]-[3.45388,12.42588,.02999,13.68933,24.51945,59.5051]))<.00005
    report=[];modified=[]
    for i,g in enumerate(select(a,l)):
        n=np.array([[0.,-1.,0.],[0.,1.,0.],[1.,0.,0.],[-1.,0.,0.]])[i//2]
        ids=a.groups[g];xyz=a.tri[ids]
        assert abs(xyz[:,:,2].max()-43.012)<.0001
        x=np.unique(a.t[ids]);q=p[x]@n;plane=(tower@n).max();gap=q.min()-plane
        assert .0233<gap<.0251
        b=x[abs(q-q.min())<.00002]
        assert len(b)>=8
        # Exact contact with the measured tower face, without protruding
        # behind it. Never displace the stepped external profile.
        p[b]+=np.outer(plane-p[b]@n,n)
        old=normal(xyz);new=normal(p[a.t[ids]])
        assert (old*new).sum(1).min()>.999999
        modified.extend(ids);report.append(dict(original=g,towards=n.tolist(),separation_m=gap,contact_count=len(b)))
    return modified,report
