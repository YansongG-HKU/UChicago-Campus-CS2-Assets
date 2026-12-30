"""Survey detached trim against its actual surrounding masonry."""
from geo import *
from building_parts import soup
from vertex_move import relocate
R=key("RyersonLaboratory");E=key("EckhartHall");both=(R,E)
def bodies(a):
    labels=tags(a.tri,(.001,))[0]
    fixed=np.unique(labels[a.tri[:,:,2].min(1)<.015])
    b=soup(a.tri[np.isin(labels,fixed)])
    seq={int(g):np.flatnonzero(labels==g)for g in np.unique(labels)if g not in fixed}
    return b,seq
def candidates(t,s,b):
    p=t[s]
    lo,hi=bounds(p);h=hi-lo;cen=(lo+hi)/2
    length=np.argsort(h[:2])
    ax=int(length[0]);v=np.eye(3)[1-ax]
    if h[ax]>.35:
        mat=np.cov(p[:,:,:2].reshape(-1,2).T)
        theta,V=np.linalg.eigh(mat)
        v=np.r_[V[:,1],0.]
        if v[0]<0:v*=-1
    n=v[[1,0,2]]*[-1,1,1]
    result=[]
    for r in [n,-n]:
        u=p@v;y=p@r;z=p[:,:,2]
        xlo,xhi,alo,ahi=u.min(),u.max(),y.min(),y.max()
        # Cast from the closest candidate arris to the measured face.
        x,height=np.meshgrid(np.linspace(xlo+.021*(xhi-xlo),xhi-.021*(xhi-xlo),27),
                  z.min()+np.array([.126,.364,.644,.893])*(z.max()-z.min()))
        q=x.ravel()[:,None]*v+alo*r;q[:,2]=height.ravel()
        f,h0,_=b.cast(q+.00005*r,np.tile(-r,(len(q),1)))
        good=(f>=0)&(h0<.49)&(h0>.00005)&(b.n[f]@r>.80)
        data=h0[good]-.00005
        result.append((float(np.sum(good)),data,r,alo,ahi,f,q,h0,good))
    return min(result,key=lambda x:(-x[0],np.median(x[1]) if len(x[1])else 999.))
def walk(d,k,l):
    a=asset(d,k,l);b,q=bodies(a)
    hist=defaultdict(list)
    for g,s in q.items():
        count,ds,n,lo,hi,f,p,h,v=candidates(a.tri,s,b)
        m=Counter(np.round(ds,4).tolist()).most_common(2)
        hist[len(s),round(float(hi-lo),3),tuple(m)].append(g)
    print(k,l,len(q),len(hist))
    for name,ids in sorted(hist.items(),key=lambda x:-len(x[1])):
        print(len(ids),name,ids[0],desc(a.tri[q[ids[0]]]))
if __name__=='__main__':
 for k in both:
    for l in (1,0):walk(P(sys.argv[1]),k,l)
