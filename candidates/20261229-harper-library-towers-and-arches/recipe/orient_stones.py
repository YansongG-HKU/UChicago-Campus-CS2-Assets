"""Use closed orientable shells only. Resolve edge parity first, then select positive signed volume."""
from geo import *
from components import weld,topology
def signed(t):
    center=t.mean((0,1));return np.linalg.det(t-center).sum()/6.
def parity(t):
    a=t.ravel().astype('i8');b=np.roll(t,-1,1).ravel().astype('i8')
    assert (a!=b).all()
    lab=np.minimum(a,b)*(int(t.max())+1)+np.maximum(a,b)
    ix=np.argsort(lab,kind='stable')
    w=np.r_[0,1+np.flatnonzero(np.diff(lab[ix])),len(lab)]
    cnt=np.diff(w)
    single=ix[w[:-1][cnt==1]]//3
    ambiguous=ix[np.repeat(cnt>2,cnt)]//3
    i=ix[w[:-1][cnt==2]];j=ix[w[:-1][cnt==2]+1]
    flip=((a[i]<b[i])==(a[j]<b[j]))
    return i//3,j//3,flip,single,ambiguous
def orient_pieces(x,t,check=False):
    h,k,f,e,m=parity(t)
    adj=[[]for _ in range(len(t))]
    for a,b,s in zip(h.tolist(),k.tolist(),f.tolist()):
        adj[a].append((b,s));adj[b].append((a,s))
    idx=np.full(len(t),-1,int);flag=np.zeros(len(t),bool)
    groups=[];skip=set()
    for i in range(len(t)):
        if idx[i]>=0:continue
        g=len(groups);q=[i];idx[i]=g;groups.append(q)
        for r in q:
            for u,inv in adj[r]:
                expected=bool(flag[r])^inv
                if idx[u]!=-1:
                    if bool(flag[u])!=expected:skip.add(g)
                    continue
                idx[u]=g;flag[u]=expected;q.append(u)
    open0=set(idx[e]);multi=set(idx[m]);fail=set();changed=[]
    status=[]
    for g,q in enumerate(groups):
        I=np.array(q);y=t[I].copy();s=flag[I].copy()
        y[s]=y[s,::-1]
        if g in open0 or g in skip:
            status.append('open'if g in open0 else 'parity')
            continue
        if g in multi:
            h0,k0,f0,e0,m0=parity(y)
            if len(e0)or f0.any()or len(m0):
                status.append('junction');continue
        u=x[y];vol=signed(u)
        if abs(vol)<1.e-10:
            status.append('thin');continue
        if vol<0:s=~s
        changed.extend(I[s])
        status.append('reversed' if s.any() else 'unaltered')
    return np.asarray(sorted(changed),int),idx,groups,status
if __name__=='__main__':
 from base_footprint import A
 from hnrib import pieces,join_ends
 a=asset(P(sys.argv[1]),A,0)
 pp,drop,updates=join_ends(a,pieces(a),.0195)
 for mode in ['raw','uncut','new']:
    print(mode,flush=True)
    items=np.arange(len(a.t))
    if mode=='raw':x,t=a.p,a.t.copy()
    elif mode=='uncut':x,t=weld(a.p,a.t,1.e-5)
    else:
        items=np.setdiff1d(items,drop)
        x,t=weld(pp,a.t[items],1.e-5)
    ix,idx,groups,status=orient_pieces(x,t)
    h,k,f,e,m=parity(t)
    print('repaired',len(ix),'groups',Counter(status),flush=True)
    t[ix]=t[ix,::-1]
    h,k,f,e,m=parity(t)
    print('left',f.sum(),Counter(status[idx[i]]for i in h[f]))
    for name in set(status)-{'unaltered','reversed'}:
       s=[c for c,k in zip(groups,status)if k==name]
       print(name,len(s),Counter(len(u)for u in s).most_common(8),flush=True)
       for q in sorted(s,key=len,reverse=True)[:4]:
         print(min(items[q]),len(q),desc(x[t[q]]))
