"""Frames in the pre-existing local wall frames. Keep all wall folds, roof, equipment and openings."""
from frames_rebate import raw
from geo import *
from plane_clip import chart,to_mesh
from reveal_study import loose
from cross_ledger import cross
from reg_witness import windows
K='Chicago/BakerDining'
def wall(m):
    return next(g for i,g in m.groups.items()if len(g)==84)
def refs(m):
    f=wall(m);t=m.tri[f]
    n=normal(t)
    floors=t[:,:,2].max(1)<.0001;vertical=abs(n[:,2])<.0001;roof=~(floors|vertical)
    return dict(deck=f[floors],wall=f[vertical],roof=f[roof])
def frames(m):
    f=refs(m)['wall'];t=m.tri[f];n=normal(t)
    stats=[]
    for i,ax in enumerate(n):
        h=t[i,0]@ax
        if any(ax@w[0]>.999999 and abs(w[1]-h)<.0001 for w in stats):continue
        ix=f[(n@ax>.999999)&(abs(t@ax-h).max(1)<.0001)]
        xy=chart(t[i],ax);R=np.c_[xy,ax]
        q=m.tri[ix]@R;u=q[:,:,0].min()
        T=np.r_[u,0.,h]@R.T
        stats.append((ax,h,ix,q[:,:,0].max()-u,T,R))
    return stats
def matches(m,level,D):
    f=frames(m)
    w=raw(D,K,level,'_Win')
    C=defaultdict(list)
    for a in [w,m]:
      for i,g in a.groups.items():
        if len(g)==84:continue
        t=a.tri[g];val=[]
        for j,(n,h,ix,width,T,R)in enumerate(f):
            p=(t-T)@R;lo,hi=bounds(p)
            z=abs(p[:,:,2]).max()
            score=z+max(0.,hi[0]-width)+max(0.,-lo[0])
            val.append((score,j,lo,hi))
        s,j,lo,hi=min(val,key=lambda x:x[0])
        C[j].append((int(i),len(g),round(s,4),lo.round(4),hi.round(4),('W' if a==w else 'B')))
    return f,C
def prism(t,vector):
    side={}
    for tri in t:
        for i in range(3):
            u,v=tri[i-1],tri[i]
            pair=(tuple(u.round(6)),tuple(v.round(6)))
            inv=pair[::-1]
            if inv in side:del side[inv]
            else:side[pair]=[u,v]
    out=[t,t[:,::-1]+vector]
    for u,v in side.values():out.append([[v,u,u+vector],[v,u+vector,v+vector]])
    return np.vstack(out)
class Plan:
    def __init__(self,m):
        self.m=m
        self.areas=[]
    def add(self,t,tag='aluminum',span=-1,ix=None):
        t=np.asarray(t,dtype=float)
        assert np.all(np.isfinite(t))
        self.areas.append((t,tag,int(span),ix))
    def keep(self,ix,tag,span=-1):
        self.add(self.m.tri[ix],tag,span,np.asarray(ix,int))
    def complete(self):
        self.t=np.vstack([a for a,_,_,_ in self.areas])
        self.desc=np.repeat([s for _,s,_,_ in self.areas],[len(t)for t,*_ in self.areas])
        self.spans=np.repeat([i for _,_,i,_ in self.areas],[len(t)for t,*_ in self.areas])
        self.id=np.repeat(np.arange(len(self.areas)),[len(t)for t,*_ in self.areas])
        self.ref=np.concatenate([ix if ix is not None else np.full(len(t),-1)for t,_,_,ix in self.areas])
        self.n=flat(self.t)
        return self
def clip_slats(t,o,R):
    x=(t-o)@R
    rear=x[:,:,2].min()
    assert .0899<rear<.0901
    x[:,:,2][x[:,:,2]<rear+.00002]=-.0025
    return o+x@R.T
def mitre(t,O,R,w):
    a=(t-O)@R
    q=a[:,:,0]
    q[q<.00005]+=.0022
    q[q>w-.00005]-=.0022
    return O+a@R.T
def ridge(t,o,R):
    x=(t-o)@R
    q=np.unique(np.round(x.reshape(-1,3),8),axis=0)
    q=q[np.argsort(q[:,0])]
    assert len(q)==4
    a=q[:2][np.argsort(q[:2,1])]
    b=q[2:][np.argsort(q[2:,1])]
    u,v=a.mean(0),b.mean(0)
    u[2]-=.022;v[2]-=.022
    p=np.array([a[0],b[0],b[1],a[1],u,v])
    ids=[[0,1,2],[0,2,3],[3,2,5],[3,5,4],[1,0,4],[1,4,5],[0,3,4],[1,5,2]]
    return o+p[ids]@R.T
def crest(t,T,R):
    x=(t-T)@R
    v=np.unique(x.reshape(-1,3),axis=0)
    assert len(v)==8
    q=v[np.argsort(v[:,0])]
    def end(P):
        return np.array([P[P[:,1].argmin()],P[P[:,1].argmax()],P[P[:,2].argmax()]])
    L,U=end(q[:4]),end(q[4:])
    pts=np.vstack([L,U])
    faces=np.array([[0,3,5],[0,5,2],[2,5,4],[2,4,1],[1,4,3],[1,3,0],[0,2,1],[3,4,5]])
    p=T+pts[faces]@R.T
    n=normal(p)
    backward=((p.mean(1)-p.mean((0,1)))*n).sum(1)<0.
    p[backward]=p[backward,::-1]
    return p
def blade(T,R,width,closed):
    # Fold the lowest course over its actual midline so a ray from below
    # finds the same sill, instead of the roof edge six metres higher.
    q=np.array([[x,y,d]for x in (.0022,width-.0022)for y,d in ((.230,-.0025),(.290,-.0025),(.26,.150))])
    f=[[0,3,5],[0,5,2],[2,5,4],[2,4,1],[1,4,3],[1,3,0],[0,2,1],[3,4,5]]
    t=T+q[f if closed else f[:4]]@R.T
    inside=((t.mean(1)-(T+q.mean(0)@R.T))*normal(t)).sum(1)<0.
    t[inside]=t[inside,::-1]
    return t
def near(d,mid=False,paired=False):
    m=raw(d,K,0)
    body=Plan(m)
    f,C=matches(m,0,d)
    g=wall(m);ii=f[13][2]
    assert len(ii)==2
    body.keep(g[~np.isin(g,ii)]if paired else g,'envelope')
    seen=[];cnt=Counter()
    for j,(n,h,ix,width,T,R)in enumerate(f):
        for i,k,s,lo,hi,tag in sorted(C[j]):
            if tag=='W':continue
            g=m.groups[i]
            a=m.tri[g]
            seen.extend(g)
            if s>2.:
                body.keep(g,'skylight');continue
            if lo[2]<0:
                if paired and j==13:continue
                body.add(mitre(a,T,R,width),'lip',j);continue
            if j in (0,1,13,14,15,16,17):
                # Draw only the back arris into the substrate. The exterior
                # profile, spacing and both longitudinal edges remain fixed.
                if paired and j==13:continue
                if mid:
                    if lo[1]<.231:body.add(blade(T,R,width,True),'blade',j)
                    continue
                body.add(mitre(clip_slats(a,T,R),T,R,width),'slat',j);continue
            if k==2:
                assert (normal(a)@n>.99999).all()
                v=ridge(a,T,R) if mid else prism(a,-.022*n)
                body.add(v,'rail',j)
                cnt['closed_ribbon']+=1
                continue
            if i==278:body.keep(g,'step',j);continue
            if mid and abs(lo[1]-2.0775)<.00005:continue
            if i in (284,290):
                if mid:continue
                # The handle stems already lie over a push bar. Close only its offset.
                u=(a-T)@R
                u[:,:,2][u[:,:,2]<.216]=.184
                body.add(T+u@R.T,'hardware',j)
                continue
            if abs(lo[1]-.16)<.0001 and abs(hi[1]-.24)<.0001:
                # Seat the existing diamond sill. Its front upper arris and
                # centred longitudinal edge are unchanged, with no new box.
                u=(a-T)@R
                sel=u[:,:,2]<.06005
                assert np.max(abs(u[:,:,1][sel]-.20))<.00002
                u[:,:,2][sel]=-.002
                u[:,:,1][sel]=.159
                body.add(crest(T+u@R.T,T,R)if mid else T+u@R.T,'sill',j)
                cnt['returns']+=1
            elif mid and hi[0]-lo[0]>1. and lo[1]>3.60 and k==12:
                body.add(crest(a,T,R),'crest',j)
            elif i in (2761,2821,2833):
                u=(a-T)@R
                u[:,:,1][u[:,:,1]>5.95]-=.003
                u[:,:,1][u[:,:,1]<3.71]+=.002
                body.add(T+u@R.T,'frame',j)
            else:body.keep(g,'frame',j)
    assert len(set(seen))+84==len(m.t)
    assert cnt==dict(returns=12,closed_ribbon=33),cnt
    return body.complete()
def check(d,p,l):
    m=to_mesh(p.t);w=readmesh(d,K,l,'_Win')
    attached,off=loose(m)
    print(l,len(p.t),Counter(p.desc.tolist()),len(off),[(int(t[0]),len(t),p.desc[t[0]],int(p.spans[t[0]]),desc(p.t[t]))for t in off[:5]])
    print('sections',cross(m,w)[0][:6],windows(m,w,19))
    from planeaudit import test
    from surface import topology
    print(topology(m.p,m.t,.00001))
    print({k:[v['count'],round(v['pairwise_m2'],6)]for k,v in test(m).items()})
if __name__=='__main__':
    d=P('v209')
    for l in [0,1]:check(d,near(d,l==1),l)
