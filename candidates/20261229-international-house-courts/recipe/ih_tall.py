"""Preserve both courts and each of the 10 footings. Fit closed roof sections to original ridge stations."""
from ih_shaft import *
from cross_ledger import cross
def shape(d):
    a=asset(d,K,2);n=asset(d,K,0)
    # Raise only the tower's flat weathering surface to the existing central cap.
    assert abs(a.tri[a.group(137),:,2].max()-41.77)<.00004
    b=parts(n)
    gables=[extract(r)for r in caps(a)]
    # Edge caps sit 4 mm into the surface. Keep their projected profile and peak.
    for i,t in enumerate(gables):
        if i%3:
            t[:,:,2][np.abs(t[:,:,2]-np.min(t[:,:,2]))<.0001]-=.004
        else:
            ax=0 if i in (0,12)else 1
            t[:,:,ax]+=.003*np.sign(t[:,:,ax]-np.mean(t[:,:,ax]))
        # At three shared gables the low wing meets a high wall with actual windows.
        # Return only the buried end toward the eave. The original outer coping stays fixed.
        if i in (3,5,15,17,18,20):
            wall=9.5 if i<6 else -12.5
            high=np.abs(t[:,:,2]-t[:,:,2].max())<.0001
            rear=np.abs(t[:,:,1]-t[:,:,1].max())<.0001
            t[:,:,1][rear&high]=wall-((.062 if i%3 else .065) if i>=18 else (.031 if i%3 else .034))
            t[:,:,1][rear&~high]=wall+(.001 if i%3 else .002)
    # The parapet and its coping share a continuous perimeter. Preserve the eight chimney stations.
    top_ring=block([-10.56,9.44,41.598],[.56,21.56,42.445])-block([-10.,10.,41.56],[0.,21.,42.46])
    pieces=[*b,*gables,extract(top_ring)]
    pieces.extend([extract(measured(a,i))for i in range(191,239,6)])
    t=np.vstack(pieces)
    return t
