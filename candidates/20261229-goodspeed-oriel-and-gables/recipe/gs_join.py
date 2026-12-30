"""End the original wall frames at the measured oriel instead of passing them through its glazing."""
from gs_frames import *
from edge_class import classify
from visibility_street import exposure
from support_scan import clusters
from vertex_move import pierce
from surface import flat
def finish(d,out,l):
    a=asset(d,K,l);w=readmesh(d,K,l,'_Win');m=soup(a.tri)
    groups=group(a);cross=impacts_opaque(m,w)
    bay=[g for g,x in a.groups.items()if len(x)==172 and abs(a.tri[x][:,:,0].min()+7.4125)<.0001]
    assert len(bay)==1
    left,right=[],[]
    lo,hi=bounds(a.tri[a.group(*bay)])
    assert abs(lo[1]-4.216)<.00001 and abs(hi[1]-6.916)<.00001
    p=a.p.copy();history={}
    for g in candidates(a):
        ii=a.group(g);ix=np.unique(a.t[ii]);t=a.tri[ii]
        if t[:,:,1].min()>5.:
            # The entire opening [5.81,6.84] is behind the oriel at [4.216,6.916].
            # Retain its backing and window object. Omit the outward stop and hood.
            right.extend(map(int,ii));continue
        low,high=bounds(t);end=ix[p[ix,1]>4.5]
        if len(t)==48:baseline=4.645;target=4.169
        elif len(t)==36:baseline=4.815;target=4.191
        else:baseline=4.825;target=4.216
        assert len(end)
        p[end,1]-=baseline-target
        left.extend(map(int,ii))
        history[int(g)]=dict(source=baseline,target=target,points=len(end))
    assert len(left)==len(right)==(144 if l else 324),(len(left),len(right))
    bars=[]
    for g in np.unique(groups[cross]):
        ix=a.group(g);v=np.unique(a.t[ix]);t=a.tri[ix]
        if len(ix)!=12 or t[:,:,0].min()>-7:continue
        f=int(np.argmin(np.linalg.norm(w.tri.mean(1)-t.mean((0,1)),axis=1)))
        n=w.n[f];x=(p[v]-w.tri[f,0])@n
        assert abs(x.min()+.033)<.0001 and abs(x.max()-.087)<.0001
        # Retain the outside and bearing edges. Seat the back edge 0.6 mm in front of the pane.
        rv=v[x<-.02]
        p[rv]+=(.0006-x[x<-.02,None])*n
        bars.append(dict(start=int(g),plane=f,min=float(x.min()),fixed=len(rv)))
    assert len(bars)==9,bars
    # Match the 36 oriel return corners to their own backplate, 18 mm behind each pane.
    from scipy.spatial import cKDTree
    face=a.group(*bay)
    corners=np.unique(a.t[face])
    rear=np.hstack([x for x in a.groups.values()if len(x)==2 and a.tri[x][:,:,0].max()<-6.69])
    assert len(rear)==18
    support=np.unique(a.t[rear])
    dist,match=cKDTree(a.p[support]).query(a.p[corners])
    near=(dist<.019)
    assert near.sum()==36 and abs(dist[near]-.018).max()<.00004
    p[corners[near]]=a.p[support[match[near]]]
    # The middle row also has six vertices on an intermediate split at z=8 m.
    # A corner-only test leaves a narrow triangular opening at the back of each jamb.
    horiz,closest=cKDTree(a.p[support,:2]).query(a.p[corners,:2])
    splits=(horiz<.019)&~near
    assert splits.sum()==6 and np.all(abs(a.p[corners[splits],2]-8.)<.00002)
    for vid in corners[splits]:
        pt=a.p[vid]
        ends=support[(np.linalg.norm(a.p[support,:2]-pt[:2],axis=1)<.019)&(a.p[support,2]>5)&(a.p[support,2]<9)]
        ends=ends[np.unique(a.p[ends],axis=0,return_index=True)[1]]
        assert len(ends)==2,(vid,a.p[ends])
        low,high=a.p[ends[np.argsort(a.p[ends,2])]]
        p[vid]=low+(high-low)*((pt[2]-low[2])/(high[2]-low[2]))
    changed=np.flatnonzero((p[a.t]!=a.tri).any((1,2)))
    assert not np.intersect1d(changed,right).size
    t=p[a.t]
    # The original inner block was visible through the 18 mm perimeter slot before seating the reveals.
    drop=right+a.group(0).tolist()
    f,b=exposure(soup(t),a.group(0),13,32,drop=set(drop))
    assert not (f+b).any(),(f,b)
    a1=soup(np.delete(t,drop,axis=0))
    before=classify(m,w);after=classify(a1,w)
    print(l,before,after,flush=True)
    assert after['deep']==0
    anchor=clusters(a1.tri)
    print(l,[(v['above'],v['high_big'])for v in anchor],flush=True)
    assert not anchor[0]['above']
    nn=flat(t[changed])
    cos=(normal(t[changed])*normal(a.tri[changed])).sum(1)
    nn[cos>.999999999]=a.n[changed[cos>.999999999]]
    assert cos.min()>.83
    # Retire only the three permanently covered internal rooms. Test against surviving
    # opaque masonry alone before verifying the exact UV correspondence to the last tier.
    from surface import Asset
    from uv_match import canonical
    wi=Asset(d/'staged',d/'cache',K,K.split('/')[1],l,'_Win')
    occluded=np.arange(72,78)
    low,high=bounds(wi.tri[occluded])
    assert low[1]>lo[1] and high[1]<hi[1] and low[2]>lo[2] and high[2]<hi[2]
    occ=soup(np.r_[a1.tri,wi.tri[occluded]])
    off=np.arange(len(a1.t),len(occ.t))
    rays_f,rays_b=exposure(occ,off,n=32,num=144,drop=set(off))
    print('rear occlusion',l,rays_f,rays_b,flush=True)
    assert not rays_f.any()
    rest=np.delete(w.uv,occluded,axis=0)
    assert canonical(rest)==canonical(readmesh(d,K,2,'_Win').uv)
    hidden=wi.write(out/'edits',occluded,[],[],[])
    savej(out/'records'/(K+f'-windows-{l}.json'),dict(covered=occluded.tolist(),grid=32,azimuths=144,front=rays_f.tolist(),back=rays_b.tolist(),split_points=corners[splits].tolist(),export=hidden))
    info=a.write(out/'edits',np.r_[drop,changed],t[changed],a.q[changed],nn,eps=1e-9)
    savej(out/'records'/(K+f'-{l}.json'),dict(origin=lo.tolist(),end=hi.tolist(),stop_changes=history,inside=right,transoms=bars,seats=dist[near].tolist(),
        backing_omitted=a.group(0).tolist(),outer_rays=dict(n=13,az=32,el=14,front=f.tolist(),back=b.tolist()),
        before=before,after=after,support=anchor,export=info))
if __name__=='__main__':
 for l in [1,0]:finish(P(sys.argv[1]),P(sys.argv[2]),l)
