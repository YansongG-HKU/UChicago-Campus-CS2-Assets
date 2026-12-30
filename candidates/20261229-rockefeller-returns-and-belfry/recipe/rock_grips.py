from base_footprint import *
from building_parts import oriented
def support(p,n,body):
    # The detached grip is vertical. Use its rear ridge and the surface
    # directly behind, retaining clearance in the central gripping zone.
    assert np.array_equal(n,[0.,-1.,0.])
    q,r=bounds(p);x,y,z=(q+r)*.5
    assert abs(z-2.164)<.01 and abs(y+38.6319)<.001
    result=[]
    for v in [q[2]+.042,r[2]-.042]:
        h0=np.array([[x-.012,v],[x,v-.013],[x+.012,v],[x,v+.013]])
        s=np.insert(h0,1,r[1],axis=1)
        i,h,w=body.cast(s,np.broadcast_to(-n,s.shape))
        assert (i>=0).all()and .022<h.min() and h.max()<.45 and np.ptp(h)<.00005 and (body.n[i]@n>.999).all(),h
        f=s+n*.015
        b=s-n*(h.max()+.00015)
        T=[f[[0,1,2]],f[[2,3,0]],b[[0,1,2]],b[[2,3,0]]]
        for j in range(4):
            k=(j+1)%4
            T.extend([[f[j],b[k],b[j]],[f[j],f[k],b[k]]])
        result.extend(oriented(T,(f+b).mean(0)*.5))
    return result,h.max()
