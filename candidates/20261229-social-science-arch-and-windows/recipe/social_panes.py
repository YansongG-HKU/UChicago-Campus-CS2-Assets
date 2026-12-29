from geo import *
from building_parts import soup,box,solid,planar,oriented
from surface import Asset
def perimeter(t):
    _,ip,iv=np.unique(np.round(t.reshape(-1,3),5),axis=0,return_index=True,return_inverse=True)
    ind=iv.reshape(-1,3);e=np.stack([ind,np.roll(ind,-1,axis=1)],axis=2).reshape(-1,2)
    _,idx,num=np.unique(np.sort(e,1),axis=0,return_counts=True,return_inverse=True)
    return t.reshape(-1,3)[ip[e[num[idx]==1]]]
from edge_class import classify
from support_scan import clusters
from scipy.spatial import cKDTree
K=key("SocialSciencesResearch")
def win(d,l):return Asset(d/'staged',d/'cache',K,'SocialSciencesResearch',l,'_Win')
def panes(a,w):
    pts=[(int(i),w.tri[ix])for i,ix in w.groups.items()]
    for i,t in pts:
        n=normal(t)[0]
        assert np.min(normal(t)@n)>.9999,(i,n,normal(t).min(0))
        n[np.abs(n)<1e-5]=0;n/=np.linalg.norm(n)
        u=np.cross(n,[0.,0.,1]);u/=np.linalg.norm(u)
        R=np.column_stack([u,n,[0,0,1.]])
        lo,hi=bounds(t@R)
        assert hi[1]-lo[1]<5e-5
        yield i,t,R,lo,hi
def boards(a,w):
    items=list(panes(a,w))
    ix=[];centres=[]
    for q,s in a.groups.items():
        t=a.tri[s]
        if len(t)>22:continue
        if (normal(t)@normal(t)[0]<.99999).any():continue
        ix.append(q);centres.append(np.mean(bounds(t),0))
    tree=cKDTree(centres)
    for i,t,R,lo,hi in items:
        dd,h=tree.query(np.mean(bounds(t),0))
        if dd>.2:yield i,t,R,lo,hi,None,None,None;continue
        b=a.group(ix[h]);q=a.tri[b];x,y=bounds(q@R)
        assert np.min(normal(q)@R[:,1])>.99999,(i,ix[h],normal(q)[0],R)
        yield i,t,R,lo,hi,b,x,y
def notch(a,w,trial):
    # This pane passes through the jamb, which is a complete 1.44 x 4.60 x 12.50 m prism.
    from components import topology
    match=[]
    for g,x in a.groups.items():
        if len(x) not in (12,20):continue
        p=a.tri[x];lo,hi=bounds(p)
        if np.allclose(np.r_[lo,hi],[2.6,7.075,0.,4.04,11.675,12.5],atol=3e-5):
            match.append(g)
            assert not any(topology(a.p,a.t[x]).values())
            assert abs(np.linalg.det(p).sum()/6.-1.44*4.6*12.5)<.002
    assert len(match)==1
    old=w.group(289);t=w.tri[old];uv=w.q[old]
    assert len(old)==2 and normal(t)[:,1].min()>.99999
    assert np.allclose(t[:,:,[0,2]],[[[8.025,14.65],[3.775,11.6],[3.775,14.65]],[[8.025,14.65],[8.025,11.6],[3.775,11.6]]],atol=4e-5)
    assert t[:,:,1].min()>7.09 and t[:,:,1].max()<7.18
    coords=np.array([[3.775,12.50],[3.775,14.65],[8.025,14.65],[8.025,11.6],[4.04,11.6],[4.04,12.50]])
    # Same affine UV footprint at every retained vertex including both new edge ends.
    x=(coords[:,0:1]-3.775)/4.25;z=(coords[:,1:2]-11.6)/3.05
    def shape(p):
        assert np.max(abs(p[0,1]+(p[0,0]-p[0,2])-p[1,1]))<2e-5
        P=p[0,1]+(p[1,1]-p[0,1])*x+(p[0,2]-p[0,1])*z
        return P[[[0,1,5],[5,1,2],[2,3,5],[3,4,5]]]
    q=shape(trial[old]);s=shape(uv)
    assert np.min(normal(q)[:,1])>.99999
    return old,q,s
def window_new(a,w,out,l,trial=None):
    if trial is None:trial=w.tri
    old,q,s=notch(a,w,trial)
    changed=np.setdiff1d(np.flatnonzero((w.tri!=trial).any((1,2))),old)
    faces=np.vstack([trial[changed],q])
    uv=np.vstack([w.q[changed],s])
    ns=np.vstack([w.n[changed],w.n[old].repeat(2,axis=0)])
    wset=np.vstack([np.delete(trial,old,axis=0),q])
    result=w.write(out/'edits',np.r_[changed,old],faces,uv,ns,eps=1e-9) if out else None
    return wset,result
def sheet(edges,n,eps):
    # Parallel lines of the convex frame, joined with mitered corners.
    t=edges[:,1]-edges[:,0]
    p=np.cross(t,n);p/=np.linalg.norm(p,axis=1)[:,None]
    way=(np.linalg.norm(edges[:,1,None,:]-edges[None,:,0,:],axis=2))
    ii=way.argmin(1)
    assert way.min(1).max()<.0001 and np.unique(ii).size==len(edges)
    u=p+p[ii];assert np.min(np.linalg.norm(u,axis=1))>.1
    e=u/(u*p).sum(1)[:,None];v=np.stack([e[np.argsort(ii)],e],axis=1)
    return edges+eps*v
def belt(a,b,reverse=False):
    s=np.stack([a[:,0],a[:,1],b[:,1],b[:,0]],axis=1)
    t=s[:,[[0,1,2],[2,3,0]]].reshape(-1,3,3)
    return t[:,::-1] if reverse else t
def frame_parts(a,w,info):
    result=[]
    counts=Counter()
    for i,t,r,lo,hi,b,x,y in boards(a,w):
        n=r[:,1];d=lo[1]
        arch=(len(t)>2)
        curved=abs(n[0]*n[1])>.1
        rear= .120 if arch and lo[2]>6.5 else .105 if arch else .055 if curved or (lo[2]>22 and lo[1]>10) else .015 if n[0]<-.999 else .095
        assert b is not None or rear in [.055,.015]
        e=perimeter(a.tri[b] if b is not None else t)
        assert len(e)==len(t)+2
        if b is None:e=e-n*(rear+.0004)
        else:assert np.max(abs(e@n-(d-.018)))<.00005
        # Slots carved behind the visible stop. The inside grazes the horizontal
        # glazing bars, the outside anchors into the opaque shell.
        def band(width,h):
            q=sheet(e,n,width)
            return q+(d+h-q@n)[...,None]*n
        inner=band(.00064,.104 if arch else .103)
        outer=band(.103 if arch else .056,.171 if arch else .142)
        foot=band(.12 if arch else .066,-rear-.001)
        result.extend([belt(e,inner,True),belt(inner,outer,True),belt(outer,foot,True)])
        counts['arch'if arch else 'canted'if curved else'rect']+=1
    info['families']=dict(counts)
    return result
