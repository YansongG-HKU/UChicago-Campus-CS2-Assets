"""Model-space verification of actual FBX reimports. No site or gameplay assumptions."""
from anchor_faces import fbx
from review import j,save
from rays import points,samples4
from plate_rays import inspect
from support_scan import tags
from components import topology
from pathlib import Path
import numpy as np,sys
def grid(*axes):return np.stack(np.meshgrid(*axes,indexing='ij'),axis=-1).reshape(-1,len(axes))
def cast(m,p,ax=2,s=-1):
    p=np.asarray(p,dtype=float);d=np.zeros_like(p);d[:,ax]=s
    i,t,w=m.cast(p,d)
    return i,p[:,ax]+t*s
def exact(m,p,goal,ax=2,s=-1,eps=.000055):
    i,h=cast(m,p,ax,s);ok=(i>=0)&(m.n[i,ax]*s<0)
    err=abs(h-np.asarray(goal))
    if not (ok&(err<eps)).all():
        sel=np.flatnonzero(~ok|(err>=eps));t=sel[:4]
        raise ValueError((len(sel),p[t],h[t],i[t],np.broadcast_to(np.asarray(goal),h.shape)[t]))
    return dict(samples=len(h),min_max_m=np.array([min(h),max(h)]).round(7).tolist(),max_abs_error_m=round(float(np.max(err)),7))
def pane_check(m,w,n=4):
    # A lattice is offset from frame edges. The four-sample check also
    # retains continuity with the package-level window atlas checks.
    if n==4:r=samples4()
    else:
        r=np.array([[u,v,1-u-v]for u in np.linspace(.04,.96,n) for v in np.linspace(.04,.96,n) if u+v<.98])
    p,n,a=points(w,r)
    i,d,_=m.cast(p+.00015*n,n);b,g,_=m.cast(p+.00015*n,-n)
    hit=i>=0;valid=b>=0
    return dict(stations=len(i),first_outward=int(hit.sum()),outward_lt_0_7m=int(((d<.7)&hit).sum()),
           missed_back=int((~valid).sum()),below_1mm=int(((g<=.00115)&valid).sum()),deep_20cm=int(((g>.20015)&valid).sum()),
           in_front_area_weighted_m2=round(float(a[hit].sum()),4),
           backing_distance_m_p0_p50_p100=np.percentile(g[valid]-.00015,[0,50,100]).round(6).tolist())
def audit(prev,root,k,l,body=True):
    F,m=fbx(root,k,l);f,old=fbx(prev,k,l)
    info={}
    for path,p,key,M in [(prev,f,'before',old),(root,F,'after',m)]:
        lab=tags(M.tri,[.001])[0]
        valid=M.tri[:,:,2].min(1)<.01
        d=inspect(M)[0]
        info[key]=dict(topology=topology(M.p,M.t,.00001),triangles=len(M.t),
          extent_m=np.stack((M.p.min(0),M.p.max(0))).round(5).tolist(),
          disconnected_groups_above_grade=len(set(lab)-set(lab[valid])),
          exposed_plate_centers=d['centers_exposed'],exposed_pairs_m2=d['area_of_exposed_pairs_m2'])
        if body:
            wf,w=fbx(path,k,l,'_Win')
            info[key].update(window=pane_check(M,w),fine_window=pane_check(M,w,12))
    return m,info
