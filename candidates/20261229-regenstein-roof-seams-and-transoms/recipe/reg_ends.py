"""Finish the two returns on the original FBX positions, before export and independent readback."""
from reg_fit import *
from reg_plan import uv
from scipy.spatial import cKDTree
def back(t):
    # West end of the tall south wall: the curtain backing is 12 mm
    # beyond the rise above the 27.93 m roof. Stop it at the rise itself.
    x,y,z=t.transpose(2,0,1)
    j=np.flatnonzero((abs(y+39.2915).max(1)<.00008)&(z.max(1)>30.19)&(z.min(1)<.0001))
    assert len(j)==2
    v=t[j];l,b,_=v.min((0,1));r,B,H=v.max((0,1))
    assert abs(l+9.6771)<.0001 and abs(r-8.5076)<.0001 and B-b<.00001
    lower=quad([l,b],[r,b],0.,27.93)
    upper=quad([-9.66565,b],[r,b],27.93,H)
    upper[:,:,0][(upper[:,:,0]<0)&(upper[:,:,2]>30.)]=-9.6651
    return j,np.vstack((lower,upper))
def seat(t):
    # Reconcile the planar cap triangulation with its actual endpoints.
    # Only move endpoints coincident to within the source transform noise.
    n=normal(t);I=np.flatnonzero((abs(n[:,2])>.99999)&(t[:,:,2].min(1)>.3))
    abut=t[(abs(n[:,2])<.001)].reshape(-1,3)
    target=t[I].copy();p=target.reshape(-1,3)
    dist,j=cKDTree(abut).query(p)
    use=(dist>.0000001)&(dist<.000045)
    p[use]=abut[j[use]]
    q=normal(target)
    good=(q*n[I]).sum(1)>.99995
    d=np.linalg.norm(target-t[I],axis=2)
    keep=good&(d.max(1)>.0000001)
    t[I[keep]]=target[keep]
    return I[keep],dict(fitted=int(keep.sum()),peak_mm=float(d[keep].max()*1000))
