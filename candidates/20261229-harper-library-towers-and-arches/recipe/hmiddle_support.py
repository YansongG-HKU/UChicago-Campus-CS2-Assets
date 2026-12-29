"""Fit the springings of eight small middle arches against the resampled outer frame."""
from hmid import *
def tie(t,G,y,interactive=False):
    labels,live=dividing(t);b=soup(t[live]);w=soup(y);log=[]
    for j in np.unique(labels[~live]):
        u=np.flatnonzero(labels==j);g=np.min(G[u])
        assert len(u)==86 and len(np.unique(G[u]))==2
        s=u[G[u]==g];v=t[s].copy();p=v.reshape(-1,3)
        n=np.eye(3)[1]*np.sign(p[:,1].mean())
        z0=p[:,2].min()
        low=p[:,2]<z0+.082
        d=np.broadcast_to(-n,p.shape)
        i,h,_=b.cast(p,d);wc,wd,_=w.cast(p,d)
        if interactive:
            print(j,g,len(s),n,'samples',*[(tuple(map(float,x.round(5))),round(float(z),5),round(float(d),5))for x,z,d in zip(p[low],h[low],wd[low])][:8])
        q=low&(i>=0)&(h<.125)&((wc==-1)|(wd-h>.001))
        if not q.any():continue
        amount=float(h[q].min()+.00008)
        pick=q&(h<amount+.00001)
        p[pick]-=amount*n
        c=np.min((normal(v)*normal(t[s])).sum(1))
        print('attach',j,c,amount,flush=True)
        assert c>.4 and cut_check(v,y)==(0,0)
        t[s]=v
        log.append(dict(origin=int(g),toward=n.tolist(),metres=amount,minimum_cosine=float(c)))
    return log
