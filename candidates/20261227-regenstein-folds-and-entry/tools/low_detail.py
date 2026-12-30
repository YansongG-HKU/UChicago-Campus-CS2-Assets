"""Local Low Library corrections from the portable LOD1 cornice and balustrade."""
import numpy as np
from loft import panel,map_face
from surface import normal
def details(mid,far):
    template=far.group(620)
    t=far.tri[template]
    lo=t.min((0,1));hi=t.max((0,1))
    norm=(t-lo)/(hi-lo)
    assert len(t)==12 and np.ptp(t[:,:,2])>.2
    result=[];maps=[];groups=[]
    def box(low,high):
        result.append(norm*(np.array(high)-low)+low)
        maps.append(far.q[template])
        groups.extend([len(result)]*12)
    # The back wall, paired low courses, side rails and every third full-height post.
    # Reduce the intervening turned balusters on the far tier.
    for a in [15157,12181,13669,12187,13675,12193,12211,12229,12247,13681,13699,13717,13735]:
        g=mid.group(a)
        x=mid.tri[g]
        lo=x.min((0,1)).round(3);hi=x.max((0,1)).round(3)
        assert len(g)==12 and lo[2]>=2.4 and hi[2]<=3.551,(a,lo,hi)
        if lo[2]==2.4:lo[2]-=.015
        if a in (12181,13669,12187,13675):hi[1]=39.32
        box(lo,hi)
    # Add only the short rim projecting past the existing octagonal drum.
    # Its radial sections come from actual LOD1 vertices.
    xyz=mid.tri[mid.group(8836)].reshape(-1,3)
    rings=[]
    for z,rad in [(32.1,15.9),(32.1,16.35),(32.6,16.35),(32.6,15.6)]:
        keep=(abs(xyz[:,2]-z)<.001)&(abs(np.abs(xyz[:,:2]-[0,9]).max(1)-rad)<.001)
        pts=np.unique(xyz[keep].round(4),axis=0)
        assert len(pts)==8
        rings.append(pts[np.argsort(np.arctan2(pts[:,1]-9,pts[:,0]))])
    uv=map_face(far,template,2,1)
    ring_id=len(result)+1
    for a,b in zip(rings,rings[1:]+rings[:1]):
        for i in range(8):
            j=(i+1)%8
            result.append(panel([a[i],a[j],b[j],b[i]]))
            maps.append(uv(panel([[.05,.1],[.95,.1],[.95,.9],[.05,.9]]),True))
            groups.extend([ring_id]*2)
    return np.concatenate(result),np.concatenate(maps),np.array(groups)
