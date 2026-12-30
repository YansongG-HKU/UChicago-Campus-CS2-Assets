"""Close the backs of freestanding inset panels on the measured support.
Join existing stone ribs using their rear arrises. Preserve the front apex and the section width.
"""
from rock_bars import *
from rock_grips import support
def wire(tri):
    # Take the slot outline by cancelling oppositely directed pairs.
    x=np.column_stack([tri.ravel(),np.roll(tri,-1,axis=1).ravel()])
    _,i,n=np.unique(np.sort(x,1),axis=0,return_index=True,return_counts=True)
    assert n.max()<=2
    return x[i[n==1]]
def faces_from(q):
    return np.asarray(q)[[[0,1,2],[0,2,3]]]
def clamp_normal(n):
    a=int(np.argmax(abs(n)));r=np.eye(3)[a]*np.sign(n[a])
    assert np.linalg.norm(n-r)<.002,(n,r)
    return r
def project(b,p,n):
    i,h,w=b.cast(p,np.broadcast_to(-n,p.shape))
    return (i>=0)&(h>0.00001)&(h<.68),i,h
def close_back(a,t,b,n):
    orig=a.p[t]
    side=wire(t)
    assert len(side)==len(t)+2
    O=np.vstack([orig.reshape(-1,3),(Wgrid(7)@orig).reshape(-1,3)])
    valid,i,h=project(b,O,n)
    assert valid.all() and (normal(orig)@n>.9999).all()
    h0=h.max()
    result=[]
    # Pull the new strip through the last measured return. An unobserved
    # area must never be bridged by extrapolating from nearby stonework.
    for left,right in side:
        u,v=a.p[[left,right]]
        q=faces_from([v,u,u-n*(h0+.00008),v-n*(h0+.00008)])
        result.extend(q)
    return np.asarray(result),dict(samples=len(O),minimum=float(h.min()),maximum=float(h0),added=len(result))
def options(a,sub,flat_ids,b):
    seq=defaultdict(list)
    for j,(first,dir)in sub.items():
        if j in flat_ids:continue
        n=clamp_normal(dir);ix=a.groups[j]
        ids=np.unique(a.t[ix]);depth=a.p[ids]@n;W=np.ptp(depth)
        rear=ids[depth<=depth.min()+.00002]
        assert len(rear)>=2 and ((abs(depth-depth.min())<.00003)|(abs(depth-depth.max())<.00003)|(abs(depth-depth.mean())<W*.15)).all(),(j,len(ix),n,np.unique(depth))
        p=a.p[rear]
        # Sample both ends of each terminating seam and its middle.
        e=np.stack([a.t[ix].ravel(),np.roll(a.t[ix],-1,1).ravel()],1)
        pairs=e[np.isin(e,rear).all(1)];assert len(pairs)
        pairs=np.unique(np.sort(pairs,1),axis=0)
        points=np.vstack([p,a.p[pairs].mean(1)])
        valid,f,h=project(b,points,n)
        if not valid.any():
            print('no backing',first,j,len(ix),n,desc(p),flush=True)
            continue
        aim=np.round(np.minimum(h[valid],.65),6)
        axis=int(np.argmax(abs(n)))
        span=np.ptp(p,0);z=span[2]
        # Within an intersecting assembly choose one long vertical
        # stone member where available, so the daylight width stays fixed.
        rank=1. if z>.8 and span[1-axis]<.35 else 0.
        rank+=min(z,10)*.12+.5*valid.mean()-float(aim.min())*.6
        y,x=bounds(a.tri[ix])
        label='rib'
        if len(ix)==12:label='bar'
        if len(ix)==12 and y[1]<-38.45 and z<.48:label='handle'
        seq[first].append((rank,int(j),rear,n,aim,points,valid,f,h,span,W,label))
    return seq
def mount(d,k,l,out,mode='target'):
    a=asset(d,k,l);b,sub=splitoff(a)
    p=a.p.copy();panels=[];slabs=[];data={};uv=[];parts=[];extras=[]
    for j,(first,dir)in sub.items():
        ix=a.groups[j];n=clamp_normal(dir)
        if np.ptp(a.tri[ix]@n)<.0001:
            q,info=close_back(a,a.t[ix],b,n);slabs.extend(q);panels.extend(ix);data[j]=info
    print(l,len(data),'windows',len(slabs),'returns',flush=True)
    nb=soup(np.vstack([b.tri,a.tri[panels]]))
    # Joining the outline already supports some of the ornamental roots.
    current=np.vstack([a.tri,slabs])
    track=tags(current,(.001,))[0]
    fixed=set(track[current[:,:,2].min(1)<.01])
    seq=options(a,sub,set(data),nb)
    log=[]
    for first,choices in seq.items():
        if track[first]in fixed:continue
        candidates0=sorted(choices,key=lambda t:(-t[0],t[1]))
        use=candidates0[:1]if mode=='target' else candidates0
        for _,j,rear,n,aim,points,valid,f,h,span,W,label in use:
            if label=='handle':
                # Keep the metal grip clear. Two separate mounts will be
                # seated on the actual brown door faces.
                pins,depth=support(a.tri[a.groups[j]],n,b)
                extras.extend(pins)
                log.append(dict(group=first,member=j,kind=label,side=n.tolist(),distance=depth,width=W))
                continue
            h0=float(np.median(aim))
            if np.ptp(aim)>.005:
                h0=float(np.min(aim))
            p[rear]-=n*(h0+.00008)
            log.append(dict(group=first,member=j,kind=label,side=n.tolist(),distance=h0,range=[float(aim.min()),float(aim.max())],rear=len(rear),width=W))
    taken=np.where((p[a.t]!=a.tri).any((1,2)))[0]
    add=p[a.t[taken]]
    cos=(normal(add)*normal(a.tri[taken])).sum(1)
    print('applied',len(log),len(taken),'cos',cos.min(),len(seq),'chosen',Counter(x['kind']for x in log),flush=True)
    T=np.concatenate([np.delete(a.tri,taken,0),add,slabs,extras])
    def inspect(t):
        c=clusters(t,(.001,))[0]
        print('left',c['above'],[(x['first'],x['faces'])for x in c['largest'][:8]],flush=True)
        return c
    c=inspect(T)
    tags0=tags(T,(.001,))[0]
    quitset=np.unique(tags0[T[:,:,2].min(1)<.01])
    for z in np.unique(tags0):
        if z not in quitset:
            q=T[tags0==z]
            print('detached',z,len(q),desc(q),flush=True)
    bad=cos<.15
    if bad.any():print('bad',taken[bad][:10],flush=True)
    if not out:return
    assert not bad.any()
    Q=np.array([[[.006,.506],[.244,.506],[.244,.744]],[[.006,.506],[.244,.744],[.006,.744]]])
    assert c['above']==0 and len(extras)==48
    metal=Q+[.75,.25]
    uv=np.vstack([a.q[taken],Q[np.arange(len(slabs))%2],metal[np.arange(len(extras))%2]])
    xyz=np.vstack([add,slabs,extras])
    info=a.write(out/'edits',taken,xyz,uv,flat(xyz),eps=1.e-8)
    savej(out/'records'/('returns'+str(l)+'.json'),dict(panels={str(i):v for i,v in data.items()},joints=log,
          cosine=float(cos.min()),state=c,change=info))
if __name__=='__main__':
 for l in (1,0):mount(P(sys.argv[1]),B,l,P(sys.argv[2])if sys.argv[2]!='-'else None,*sys.argv[3:])
