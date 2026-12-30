"""Use the same stone colour, the four near bevel stations and the existing wall depths."""
from house_stitch import prepare
from house_hull import *
from house_internal import shared
from house_masonry import returns,roof_caps
from guard8 import unsafe
from strip_patch import quad
def register(d):
    # Match all rectangular mullion surrounds by the four measured corner bounds.
    a,b=map(lambda l:asset(d,K,l),[0,1])
    w=readmesh(d,K,0,'_Win');group(w)
    assert len(w.groups)==43
    for wi,ix in sorted(w.groups.items()):
        ax=int(abs(w.n[wi]).argmax())
        sign=w.n[wi,ax]
        lo,hi=np.asarray(bounds(w.tri[ix]))
        assert ax in (0,1) and abs(sign)>.99999
        def match(model,m,c):
            found=[]
            for i,g in model.groups.items():
                if len(g)!=m:continue
                q=np.asarray(bounds(model.tri[g]))
                r=np.delete(abs(q-[lo,hi]),ax,axis=1)
                e=abs(q.mean(0)-lo)[ax]
                if (abs(r-c)<.00006).all() and e<.35:found.append(i)
            i,=found
            return int(i)
        g,h=match(a,48,.08),match(b,8,.09)
        u,v=match(a,2,0.),match(b,2,0.)
        wall={0:-8.,2:-8.,4:-7.05,6:-15.50,8:-15.625}.get(wi,round(float(lo[ax]-.065*sign),2))
        count={0:2,2:2,4:3,6:4,26:3}.get(wi,1)
        yield g,u,h,v,wall,wi,ax,count
def ring(t,w,wall,mid):
    axis=np.sign(wall)
    b=axis*w[0,0,0]
    rear,centre,front=np.unique(np.round(t[:,:,0]*axis,4))
    assert abs(front-centre-.08)<.00001 and abs(rear-centre+.08)<.00001
    old=w.copy()
    lo,hi=bounds(w)
    assert (hi[0]-lo[0])<.00001 and abs(wall)<b<rear
    y,z=lo[1:];Y,Z=hi[1:]
    def corners(u,r):
        return np.array([[axis*u,a,c]for a,c in ((y-r,z-r),(Y+r,z-r),(Y+r,Z+r),(y-r,Z+r))])
    # The offset increases from zero at the back of the bevel to 4 mm at the
    # panel, so the 3 mm clearance behind the east glass remains unobstructed.
    dims=[(abs(wall),.08),(centre,.08),(front,0.),(centre,-.08),(rear,0.),(b,.004)]
    if mid:dims=[dims[0],(front-.02,.08),(front-.02,-.08),(rear,0.),dims[-1]]
    r=[corners(u,c)for u,c in dims]
    t=[]
    for p,q in zip(r,r[1:]):
        for i in range(4):
            j=(i+1)%4
            h=np.array([[p[i],p[j],q[j]],[q[j],q[i],p[i]]])
            t.append(h if axis>0 else h[:,::-1])
    for ax in (1,2):
        old[:,:,ax]+=np.where(abs(w[:,:,ax]-hi[ax])<.0001,.004,-.004)
    return np.vstack(t),old
def stoneq(a,face,num):
    q=a.q[face]
    lo=q.min(0);hi=q.max(0)
    assert np.max(abs(lo-[.004,.504]))<.0001 and np.max(abs(hi-[.246,.746]))<.0001
    # One repeated masonry material swatch, as in both upstream tiers.
    quad=np.array([[lo[0],lo[1]],[hi[0],lo[1]],[hi[0],hi[1]],[lo[0],hi[1]]])
    return np.tile(quad[[[0,1,2],[2,3,0]]],((num+1)//2,1,1))[:num]
def upgrade(d,out,clip=True):
    n=asset(d,K,0)
    units=list(register(d))
    for l in [0,1]:
        a=asset(d,K,l)
        t=[];q=[];drop=[];details=[]
        def add(tri,uv):
            t.append(tri);q.append(uv)
        for j,(i,b,h,u,wall,wid,ax,count)in enumerate(units):
            indices=a.group(u if l else b)
            g=a.group(h if l else i)
            drop.extend(g);drop.extend(indices)
            v=a.tri[indices]
            assert np.max(abs(np.asarray(bounds(v))-np.asarray(bounds(n.tri[n.group(b)]))))<.00001
            R=np.eye(3) if ax==0 else np.array([[0.,-1.,0.],[1.,0.,0.],[0.,0.,1.]])
            frame,back=ring(n.tri[n.group(i)]@R,v@R,wall,l==1)
            frame=frame@R.T;back=back@R.T
            add(frame,stoneq(n,i,len(frame)))
            add(back,a.q[indices])
            if l:
                # The thin horizontal dividers were the only remaining reverse cards in the opening.
                gh,gn=[h+4+j for j in range(count)],[i+24+6*j for j in range(count)]
                assert all(len(a.group(k))==2 for k in gh) and all(len(n.group(k))==12 for k in gn)
                assert abs(np.asarray(bounds(a.tri[a.group(*gh)]))-np.asarray(bounds(n.tri[n.group(*gn)]))).max()<.09
                drop.extend(a.group(*gh))
                ids=n.group(*gn)
                add(n.tri[ids],n.q[ids])
            details.append(dict(window=wid,returns=len(frame),wall=wall,old_bed=round(float(v[0,0,0]),5)))
        for i,ax in ([(1704,0),(1837,1)]if l==0 else [(796,0),(929,1)]):
            w=extract(stairs(a,i,ax))
            w=w[normal(w)[:,1-ax]<.9999]
            drop.extend(a.group(i))
            add(w,stoneq(n,489,len(w)))
        end,p,z=returns(a)
        drop.extend(end);add(p,z)
        caps,p,z,cut=roof_caps(a)
        drop.extend(caps);add(p,z)
        ledger=[]
        if clip:
            ids,p,z,ledger=shared(a,drop)
            drop.extend(ids);add(p,z)
        assert len(drop)==len(set(drop))
        t,q=np.vstack(t),np.vstack(q)
        assert not unsafe(q).any()
        drop,t,q,joining=prepare(a,drop,t,q)
        rec=a.write(out/'edits',drop,t,q,flat(t),eps=1.e-7)
        savej(out/'records'/K/('housing%d.json'%l),dict(jambs=details,joining=joining,arches=list(map(int,end)),roof_cuts_m2=cut,stairs=[4,3],interfaces=ledger,export=rec))
        print(l,rec['before'],rec['after'],rec['after_topology'],flush=True)
if __name__=='__main__':upgrade(*map(P,sys.argv[1:3]))
