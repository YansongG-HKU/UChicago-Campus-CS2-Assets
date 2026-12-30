"""Resample the original section lines of the arched stone mouldings."""
from hanchors import *
from orient_stones import orient_pieces
def by_group(g):
    x=np.argsort(g,kind='stable')
    return {int(g[s[0]]):s for s in np.split(x,np.flatnonzero(np.diff(g[x]))+1)}
def align(t):
    p,i=weld(t.reshape(-1,3),np.arange(t.size//3).reshape(-1,3),1.e-7)
    rev,labels,groups,state=orient_pieces(p,i)
    assert len(groups)==1 and state[0] in ('reversed','unaltered'),state
    t[rev]=t[rev,::-1]
    return t
def station(a,k,t):
    orig=a.tri[a.groups[k]]
    ax=np.argmin([len(np.unique(r.round(4)))for r in orig.reshape(-1,3).T[:2]])
    val=orig[:,:,ax];m,M=val.min(),val.max();radius=(M-m)/2
    ids=abs(val-m)<.00004
    u=np.delete(orig,ax,axis=2)
    core=np.unique(u[ids],axis=0)
    assert len(core)in(12,13,15,16),(k,len(core))
    N=len(core)
    pairs={i:set()for i in range(N)}
    tree=cKDTree(core)
    c,ind=tree.query(u)
    for p,f in zip(ind,ids):
        if f.sum()==2:
            i,j=p[f]
            pairs[i].add(int(j));pairs[j].add(int(i))
    degree=[len(v)for v in pairs.values()]
    isloop=degree.count(1)==0
    assert set(degree).issubset({1,2})
    start=degree.index(1)if not isloop else 0
    seq=[start];z=start
    while True:
        u=sorted(pairs[z]-set(seq))
        if not u:break
        seq.append(u[0]);z=u[0]
    assert len(seq)==N
    path=core[seq]
    q=t.reshape(-1,3);x=np.delete(q,ax,axis=1)
    d,j=cKDTree(path).query(x);used=d<.00008
    pairs=np.asarray([[q[(j==i)&used,ax].min(),q[(j==i)&used,ax].max()]for i in range(N)])
    assert np.all(np.diff(pairs,axis=1)>.02)
    return int(ax),path,isloop,radius,pairs
def station_selection(k,c,loop,maxgap,ends=True):
    n=len(c);arc=np.roll(c,-1,axis=0)-c
    lens=np.linalg.norm(arc,axis=1)
    if loop:
        # Fixed seam. Fine quatrefoils are fitted separately from roundels.
        seed=[0,n//3,2*n//3,n]
    else:
        seed=[0,n-1]
        for i in (1,n-2):
            if min(lens[i-1],lens[i])*2.5<max(lens[i-1],lens[i]):seed.append(i)
        seed=sorted(set(seed))
    if ends and not loop:
        seed=sorted(set(seed+[int(c[:,1].argmax())]))
    def error(l,r):
        line=c[r%n]-c[l];p=c[l+1:r]-c[l]
        t=((p@line)/(line@line)).clip(0,1)
        if len(t)==0:return -1,None
        E=np.linalg.norm(p-t[:,None]*line,axis=1)
        j=int(E.argmax())
        return E[j],l+1+j
    while True:
        loss,m=max([error(l,r)for l,r in zip(seed,seed[1:])],key=lambda h:h[0])
        if loss<=maxgap:break
        seed.append(m);seed.sort()
    return seed[:-1]if loop else seed,loss
def prism3(layers,loop):
    # Write the profile faces in a consistent edge order, then check the directed volume.
    n,width,_=layers.shape
    ids=np.arange(n if loop else n-1);v=layers[ids];w=layers[(ids+1)%n]
    v1=np.roll(v,-1,1);w1=np.roll(w,-1,1)
    t=np.concatenate([np.stack([v,w,w1],2).reshape(-1,3,3),np.stack([v,w1,v1],2).reshape(-1,3,3)])
    if not loop:
        extra=np.array([layers[i,[0,k,k+1]]for i in [-1,0]for k in range(1,width-1)])
        t=np.vstack([t,extra])
    return align(t)
def mould(st,j,kind=3,offset=.68):
    ax,c,loop,r,p=st
    C=c[j];height=p[j]
    V=np.roll(C,-1,0)-C
    v=V/np.linalg.norm(V,axis=1)[:,None];v=v[:,[1,0]]*[-1.,1.]
    d=(np.roll(v,1,0)+v)*.5
    if not loop:d[0]=v[0];d[-1]=v[-2]
    scale=np.minimum(1.35,1./np.maximum(.01,(d*d).sum(1)))
    h=(d*scale[:,None])*r
    if kind==4:
        d0=height.mean(1)
        sides=np.stack([C,C+h,C,C-h],1)
        t=np.stack([height[:,0],d0,height[:,1],d0],1)
    else:
        sign=np.sign(height.mean())
        if ax==0 and abs(height.mean())<22.5:sign=-sign
        # The original front point stays fixed in depth across all depth extensions.
        spread=np.ptp(p,axis=0)
        if max(spread)>.003:sign=1. if spread[0]>spread[1] else -1.
        if ax==0 and 37.75<abs(height.mean())<38.29 and C[:,1].min()>34.:sign=-np.sign(height.mean())
        if ax==1 and 10.31<abs(height.mean())<10.72 and C[:,1].min()>34.:sign=-np.sign(height.mean())
        i=int(sign>0.)
        front=height[:,i];back=height[:,1-i]
        plane=front-sign*(1.-offset)*r
        sides=np.stack([C,C+h,C-h],1)
        t=np.stack([back,plane,plane],1)
    return prism3(np.concatenate([sides[:,:,:ax],t[:,:,None],sides[:,:,ax:]],axis=2),loop)
