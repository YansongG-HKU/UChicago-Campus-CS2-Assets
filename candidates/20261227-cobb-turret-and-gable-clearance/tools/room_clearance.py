"""Continuous window clearance by intersecting mesh triangles with thin, axis-normal slabs.
Uses metric geometry, independent of texture opacity and ambient lighting."""
from surface import components
from rays import Mesh
from collections import Counter
import numpy as np
import shapely as sh
def trim(q,limit,sign):
    d=sign*(q[:,2]-limit)
    out=[]
    for i in range(len(q)):
        a,b=d[i-1],d[i]
        if (a>0)!=(b>0):
            out.append(q[i-1]+(q[i]-q[i-1])*a/(a-b))
        if b<=0:out.append(q[i])
    return np.asarray(out)
def slab(m,w,eps=.001,rim=.001):
    g=components(w.p,w.t,1.e-4)
    lo,hi=m.tri.min(1),m.tri.max(1)
    found=[]
    for r in g:
        v=w.tri[r]
        ax=np.ptp(v,axis=(0,1)).argmin()
        assert np.ptp(v[:,:,ax])<.00008
        axes=[(ax+1)%3,(ax+2)%3,ax];Q=v[:,:,axes]
        x=Q[:,:,2].mean()
        keep=((lo<=v.max((0,1))+eps)&(hi>=v.min((0,1))-eps)).all(1)
        shape=sh.union_all(sh.polygons(Q[:,:,:2]),grid_size=.00001).buffer(-rim)
        if shape.is_empty:continue
        ring=shape.bounds
        for f in np.where(keep)[0]:
            q=m.tri[f][:,axes]
            q=trim(q,x+eps,1)
            if len(q):q=trim(q,x-eps,-1)
            if not len(q):continue
            if any(q[:,i].min()>=ring[2+i] or q[:,i].max()<=ring[i] for i in [0,1]):continue
            a=sh.intersection(sh.MultiPoint(q[:,:2]).convex_hull,shape)
            if not a.is_empty:
                found.append((int(min(r)),int(f),int(ax),float(a.area),float(a.length)))
    return found
