"""Find the nearest original stone support behind each independent ornament."""
from hskin import *
def dividing(x,tolerance=.001):
 labels=tags(x,(tolerance,))[0]
 fixed=np.unique(labels[x[:,:,2].min(1)<.01])
 live=np.isin(labels,fixed)
 return labels,live
def wall_vectors(c,span):
 axis=np.eye(3)
 if max(span[:2])<.146 and c[2]>21.:
    if c[2]>32:
        if abs(c[0])<22.4:return [-np.sign(c[0])*axis[0]]
        if abs(c[0])>40.:return [np.sign(c[0])*axis[0]]
    return [np.sign(c[1])*axis[1]]
 if abs(span[0]-span[1])>.001:
    k=span[:2].argmin()
    if k==0:
        sign=-np.sign(c[0])if 21.8<abs(c[0])<22.49 else np.sign(c[0])
    else:sign=np.sign(c[1])
    return [sign*axis[k]]
 return [axis[0],-axis[0],axis[1],-axis[1]]
def rear(x,n,b,w,l=.395):
 u=x@n;plane=u.min()
 assert u.max()>=plane+.001
 r=abs(u-plane)<.00004
 edges=r&np.roll(r,1,1);a=x[edges];z=np.roll(x,1,axis=1)[edges]
 pts=np.unique(np.vstack([x[r],(a+z)*.5,.2*a+.8*z,.8*a+.2*z]).round(7),axis=0)
 d=np.broadcast_to(-n,pts.shape)
 f,h,_=b.cast(pts,d);y,rh,_=w.cast(pts,d)
 ok=(f>=0)&(h<l)&(h>.0004)&(b.n[f]@n>.67)
 win=(y>=0)&(rh<l)&(rh>.0001)
 if not ok.any():return None
 variants=Counter(h[ok].round(5).tolist())
 dist,num=min(variants.items(),key=lambda pr:(-pr[1],pr[0]))
 if win.any() and np.min(rh[win])<dist+.0005:return None
 cost=(.95 if np.ptp(pts[:,2])>.32 else .15)+np.minimum(np.ptp(pts[:,2])*.12,1)+float(ok.mean())*.66+num/len(ok)*.4-dist
 return dist,cost,plane,pts,ok,h,f
def brace(T,Q,G,Y,verbose=True):
    x=T.copy();labels,live=dividing(x);w=soup(Y);b=soup(x[live]);orig_ix=np.flatnonzero(live)
    placements=[];ignored=[];owners={}
    for j in np.unique(labels[~live]):
        s=np.flatnonzero(labels==j);groups=np.unique(G[s])
        t=x[s];v,V=bounds(t);span=V-v;cen=(v+V)*.5
        candidates=[]
        for n in wall_vectors(cen,span):
            if not n.any():continue
            for g in groups:
                u=s[G[s]==g]
                assert len(u)
                depth=np.ptp(x[u]@n)
                if depth<.021 or depth>1.:continue
                opt=rear(x[u],n,b,w)
                if opt is None:continue
                dist,cost,plane,pts,ok,h,f=opt
                a,b1=bounds(x[u])
                a0=x[u].copy()
                r=abs(a0@n-plane)<.00004
                a0[r]-=n*(dist+.00010)
                cos=np.min((normal(x[u])*normal(a0)).sum(1))
                if cos<.27:continue
                if len(groups)>1:cost+=.4*min((b1-a)[2],3.)-.03*depth
                candidates.append((cost,g,u,a0,n,dist,cos,pts,ok,h,f))
        if not candidates:
            ignored.append(int(j))
            if verbose:print('unresolved',j,len(s),groups[:3].tolist(),desc(x[s]))
            continue
        big=len(s)==84 and span[2]>30
        ranking=sorted(candidates,key=lambda c:-c[0])
        selected=[ranking[0]]
        if big:selected=[r for r in ranking if np.ptp(x[r[2],:,2])>30.]
        for rank,g,idx,t1,n,dist,cos,p,ok,h,f in selected:
            x[idx]=t1
            placement=dict(group=int(g),triangles=len(idx),toward=n.tolist(),distance=dist,retained_cosine=float(cos),hit_count=int(ok.sum()),
               samples=len(p),contact_ids=np.unique(G[orig_ix[f[ok]]]).tolist())
            placements.append(placement)
    print('placed',len(placements),'missing',len(ignored),flush=True)
    print('seats',Counter((p['triangles'],round(p['distance'],3))for p in placements).most_common(28),flush=True)
    return x,placements
