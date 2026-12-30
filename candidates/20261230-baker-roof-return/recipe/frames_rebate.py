"""Move only the wall-side ends of prismatic mullions that enter the parallax planes.
Do not touch front & side outlines, glass, a wider backing wall or unrelated framing."""
from geo import *
from surface import Asset
from vertex_move import relocate
from plane_clip import chart
import shapely as sh
def raw(d,k,l,s=''):
    return Asset(d/'staged',d/'cache',k,j(d/'index.json')[k]['base'],l,s)
def prep(m):
    m.hi=m.tri.max(1);m.lo=m.tri.min(1)
    m.gids=np.zeros(len(m.t),int)
    for i,g in m.groups.items():m.gids[g]=i
    m.tree=sh.STRtree(sh.box(m.lo[:,0],m.lo[:,1],m.hi[:,0],m.hi[:,1]))
def local(m,w,i):
    v=w.tri[w.groups[i]];n=normal(v)[0];c=v.mean((0,1))
    n[2]=0.;n/=np.linalg.norm(n)
    R=np.c_[chart(v,n),n];T=(v-c)@R
    if np.max(abs(T[:,:,2]))>.00008:return None
    lo=v.min((0,1));hi=v.max((0,1))
    ids=m.tree.query(sh.box(*(lo[:2]-.0001),*(hi[:2]+.0001)))
    ids=ids[(m.lo[ids,2]<hi[2]-.0001)&(m.hi[ids,2]>lo[2]+.0001)]
    u=(m.tri[ids]-c)@R
    ok=((u.max(1)>=np.r_[T[:,:,:2].min((0,1))+.0002,-.0001])&(u.min(1)<=np.r_[T[:,:,:2].max((0,1))-.0002,.0001])).all(1)
    return np.unique(m.gids[ids[ok]]),T,c,R
def measures(m,w,skip=None):
    prep(m);changes={};p=m.p.copy()
    for i in sorted(w.groups):
        r=local(m,w,i)
        if r is None:continue
        candidates,T,c,R=r
        for k in candidates:
            if skip and k in skip:continue
            ix=m.groups[k]
            if len(ix)not in (12,180):continue
            v=np.unique(m.t[ix]);P=(m.p[v]-c)@R
            lo=P.min(0);hi=P.max(0)
            if not(-.112<lo[2]<-.0005 and .018<hi[2]<.09):continue
            if not((lo[:2]>=T[:,:,:2].min((0,1))-.0001).all()and(hi[:2]<=T[:,:,:2].max((0,1))+.0001).all()):continue
            if len(ix)==12 and min((hi-lo)[:2])>.18:continue
            if ((P[:,2]>lo[2]+.00005)&(P[:,2]<hi[2]-.00005)).any():continue
            if k in changes:raise ValueError((m.k,i,k))
            front=hi[2]
            # Stagger intersecting horizontal, vertical and arched rear caps.
            depth=.016 if len(ix)>12 else .013 if hi[0]-lo[0]>hi[1]-lo[1]else .010
            if front<=.03:depth=.0095
            rear=v[P[:,2]<=lo[2]+.00005]
            # Preserve the cross section and exact orientation of the existing profile.
            p[rear]+=(depth-lo[2])*R[:,2]
            changes[int(k)]=dict(window=int(i),faces=int(len(ix)),rear_count=len(rear),initial_mm=round(float(lo[2])*1000,4),
                new_mm=depth*1000,front_mm=round(float(front)*1000,4))
    assert np.min(np.sum(normal(p[m.t])*normal(m.tri),axis=-1))>.999999
    return p,changes
def body(d,out,k,l):
    m=raw(d,k,l);w=raw(d,k,l,'_Win')
    p,changes=measures(m,w)
    if changes:
        rec=relocate(m,p,out/'edits')
        rec['groups']=changes
        print(k,l,len(changes),len(set(x['window']for x in changes.values())),rec['max_step'],flush=True)
        savej(out/'records'/k/(str(l)+'-mullions.json'),rec)
    return p,changes
if __name__=='__main__':
    d,out=map(P,sys.argv[1:3])
    for k in sys.argv[3:]:
        for l in [0,1]:body(d,out,k,l)
