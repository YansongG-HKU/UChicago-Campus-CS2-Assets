"""Unwrap two independent Pupin dome strips and transfer the intermediate bands at their actual heights."""
import numpy as np
from charts_far import compact
from rays import unit
from chart import area2
def charts(v,t,side):
    tri=v[t];dome=tri[:,:,2].min(1)>53.899
    dome&=np.ptp(tri[:,:,2],axis=1)>.002
    f=np.flatnonzero(~dome)
    ids,faces=np.unique(t[f],return_inverse=True)
    r,info=compact(v[ids],faces.reshape(-1,3).astype('i4'),side,7)
    q=np.zeros((len(t),3,2))
    q[f]=r*[1.,.855]
    for i,center in enumerate([-5.,5.]):
        sub=dome&(abs(tri[:,:,0].mean(1)-center)<3.)
        p=tri[sub]
        a=np.mod(np.arctan2(p[:,:,1]+1,p[:,:,0]-center)/(2*np.pi)+1.e-8,1)
        a[(a>.9999)|(a<.0001)]=0.
        top=p[:,:,2]>56.649
        a[top]=np.nan
        join=np.nanmax(a,1)-np.nanmin(a,1)>.5
        a[(a<.5)&join[:,None]]+=1.
        a[top]=np.nanmean(a,axis=1)[top.any(1)]
        u=(16+i*512+450*a)
        y=896.+(p[:,:,2]-53.89968)*40.
        q[sub]=np.stack([u,y],axis=2)/1024.
        assert abs(area2(q[sub])).min()>1.e-8
    info.update(analytic_cap_triangles=int(dome.sum()),angular_span_px=450)
    assert q.min()>0 and q.max()<1
    return q.astype('f4').astype('f8'),info
def projection(x,n,mid):
    # Horizontal rays sample the actual 24-sided tier, including its white
    # observation bands. A normal-directed ray would drift upward on the slope.
    X,Y,Z=x.T
    axis=np.column_stack([np.where(X>0.,5.,-5.),np.full(len(x),-1.),Z])
    dir=unit(x-axis)
    pick=(Z>53.9)&(Z<56.648)&(n[:,2]>-.01)&(abs(X)<7.751)&(Y<1.751)&(Y>-3.751)
    ids=np.flatnonzero(pick)
    o=axis[ids]+dir[ids]*3.2
    f,d,w=mid.cast(o,-dir[ids])
    good=(f>=0)&(d<3.199)&((mid.n[f]*dir[ids]).sum(1)>.01)
    return ids[good],f[good],w[good],np.abs(np.linalg.norm((x[ids]-axis[ids])[good],axis=1)-(3.2-d[good])),dict(
        targets=len(ids),source_hits=int(good.sum()),method='horizontal ring at matching height')
