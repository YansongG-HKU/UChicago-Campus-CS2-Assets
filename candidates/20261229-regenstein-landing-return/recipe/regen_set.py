"""Align the narrow western jog and eastern return from the imported plan without touching the three portals."""
from exact_grade import *
from building_parts import soup
from cross_ledger import cross
from surface import topology
from planeaudit import test
from reveal_study import loose
K=key('RegensteinLibrary')
STEP=.2
RETURN=.485
CORNER=.212
def fit(d):
    m=readmesh(d,K,2);w=readmesh(d,K,2,'_Win');u=readmesh(d,K,1,'_Win')
    raw=asset(d,K,2).tri
    assert np.max(abs(raw-m.tri))<.000012
    t=raw.copy();v=w.tri.copy()
    assert len(t)==499 and len(v)==len(u.tri)==2348 and np.array_equal(w.uv,u.uv)
    def shift(axis,orig,amount):
        mark=np.abs(t[:,:,axis]-orig)<.000065
        assert mark.any(),orig
        t[:,:,axis][mark]+=amount
    shift(0,-32.2034,STEP)
    shift(1,-19.2083,RETURN)
    shift(0,28.7685,CORNER)
    # Match the first rib across the lower reading room and its upper return.
    shift(0,42.4776,-.4)
    # Preserve the previous parallax relief and all corresponding UV charts.
    def slide(ax,x,delta):
        mark=(np.abs(w.tri[:,:,ax]-x).max(1)<.00023)
        assert mark.any(),x
        v[mark,:,ax]+=delta
    slide(0,-32.1899,STEP)
    slide(1,-19.2218,RETURN)
    slide(0,28.782,CORNER)
    c=(abs(w.tri[:,:,0]-28.782).max(1)<.00008)
    assert c.sum()==20
    # The long east return had two foreshortened bays. Restore the first in full.
    # On the second keep the 18mm setback from the new corner.
    y=u.tri[c,:,1]
    v[c,:,1]=np.minimum(y,-19.2083+RETURN-.018)
    j=(abs(w.tri[:,:,1]+19.2218).max(1)<.00022)&(w.tri[:,:,0].min(1)<29.0)
    assert j.sum()==10
    q=v[j].copy()
    q[:,:,0][q[:,:,0]<28.85]+=CORNER
    v[j]=q
    i=(np.abs(w.tri[:,:,0]-42.4641).max(1)<.00015)&(abs(w.tri[:,:,1].mean(1)+19.2083)<.55)
    v[i,:,1]+=RETURN
    q=abs(w.tri[:,:,0]-42.4641).max(1)<.00015
    assert q.sum()==136
    v[q,:,0]-=.4
    # Fit the two lights between the surviving jamb and the rib. Keep 18mm end clearance.
    h=(abs(w.tri[:,:,1]+19.2218).max(1)<.00022)&(w.tri[:,:,0].max(1)>41.)
    y=v[h].copy()
    start=float(y[:,:,0].min())
    assert start>40.7 and 42.4595<y[:,:,0].max()<42.4597
    y[:,:,0]-=.4*(y[:,:,0]-start)/(42.4596-start)
    v[h]=y
    assert (normal(t)*m.n).sum(1).min()>.999999 and (normal(v)*w.n).sum(1).min()>.999999
    assert np.max(abs(t[:,:,2]-raw[:,:,2]))==np.max(abs(v[:,:,2]-w.tri[:,:,2]))==0.
    return t,v
