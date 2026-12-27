"""Intersect the actual hip and end walls with the measured bay outlines."""
from cobb_plan import *
def notch(src,poly,omit,q=None):
    axes=[i for i in range(3) if i!=omit]
    N=normal(src)
    cut=[];T=[];Q=[]
    for i,t in enumerate(src):
        if abs(N[i,omit])<.1:continue
        tri=t[:,axes]
        f=sh.Polygon(tri)
        p=f.difference(poly)
        if abs(p.area-f.area)<1.e-10:continue
        cut.append(i)
        if p.is_empty:continue
        v=polygon(p,0.,N[i,omit]*(-1 if omit==1 else 1)>0)
        g=v[:,:,:2].reshape(-1,2)
        b=np.c_[g,np.ones(len(g))]@np.linalg.inv(np.c_[tri,np.ones(3)])
        u=b@t
        T.append(u.reshape(-1,3,3))
        if q is not None:Q.append((b@q[i]).reshape(-1,3,2))
    t=np.concatenate(T) if T else np.empty((0,3,3))
    return np.array(cut,dtype=int),t,np.concatenate(Q)if Q else None
def sides():
    # Retain the original window positions at the tower
    # intersections. Stop in the shaft where interior partitions meet.
    return sh.union_all([sh.box(y-1.384,z-.005,y+1.384,z+2.355)
             for y in [-28.6,-12.4,12.4,28.6]for z in [7.9,13.]])
def hip():
    # The projected corner returns pass inside turret profiles. Keep
    # the outer leaf clear of the horizontal mullion and the east arch.
    v=[sh.Polygon(rim(x,y,1.397/np.cos(np.pi/8),8,np.pi/8)) for x,y in TOWERS]
    v.extend([sh.box(x-.033,y-1.825,x+.033,y+1.825)
             for x in [-11.575,11.575]for y in [-8.1,8.1]])
    v.append(sh.box(14.99,-4.99,15.51,4.99))
    return sh.union_all(v)
def detail(m,p,sel):
    A=[];T=[];counter=Counter();cuts=sides()
    for i,g in m.groups.items():
        if i>=len(p) or sel[g].all():continue
        if len(g) in (132,434) and p[g,:,2].min()<.001 and np.ptp(p[g,:,0])>29.:
            a=0;rect=cuts;selset=g[(abs(p[g,:,0].mean(1))>14.55)&~sel[g]]
        elif len(g)==50 and np.ptp(p[g,:,1])>60.:
            a=2;rect=hip();selset=g
        else:continue
        inds,t,Q=notch(p[selset],rect,a,m.q[selset])
        if not len(inds):continue
        sel[selset[inds]]=True
        A.append(t);T.append(Q);counter['roof' if a else 'wall']+=len(inds)
    v=lining()
    remove,t,_=notch(v,cuts,0)
    inside=np.concatenate([np.delete(v,remove,0),t])
    return np.concatenate(A),np.concatenate(T),inside,counter
