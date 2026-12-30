"""Set the hidden arris of each projecting stone band into its backing. Keep the exposed arrises in place."""
from geo import *
from building_parts import soup
from vertex_move import relocate
K=key('KentChemicalLaboratory')
def plans(a):
 labels=tags(a.tri,(.001,))[0]
 ix=np.arange(len(labels))
 first=np.unique(labels[a.tri[:,:,2].min(1)<.015])
 assert len(first)==1
 solid=soup(a.tri[labels==first[0]])
 req=[]
 for g in np.unique(labels):
    if g==first[0]:continue
    idx=ix[labels==g];tri=a.tri[idx]
    lo,hi=bounds(tri)
    assert len(idx) in [12,36,48]
    ext=hi-lo
    if min(ext[:2])>.3:
        xy=tri.mean(1);s=np.sign(np.cov(xy.T)[0,1]);v=np.array([1,s,0])/np.sqrt(2.)
    else:v=np.eye(3)[int(np.argmax(ext[:2]))]
    n=v[[1,0,2]]*[-1,1,1]
    ids=np.unique(a.t[idx]);p=a.p[ids]
    # Ends alone are unreliable at a corner. Sample the horizontal run and each stop.
    uv=p@v;d=p@n;h=p[:,2];half=np.ptp(d)*.5
    assert .014<half<.104
    cen=np.array([(uv.min()+uv.max())/2,(d.min()+d.max())/2])
    z=np.median(np.unique(h[h>=hi[2]-.23]))
    points=cen[1]*n+np.linspace(uv.min()+.1,uv.max()-.1,25)[:,None]*v
    points[:,2]=z
    origins=np.r_[points,points]
    ns=np.repeat(np.array([n,-n]),len(points),axis=0)
    f,ray,_=solid.cast(origins,-ns)
    dot=(solid.n[f]*ns).sum(1)
    good=(f>=0)&(ray>half-.0001)&(ray<.65)&(dot>.92)
    near=np.where(good,ray,np.inf).reshape(2,-1)
    k=np.argmin(np.median(near,1)) if np.isfinite(np.median(near,1)).any()else np.argmin(np.min(near,1))
    depths=near[k];normal0=(n,-n)[k]
    req.append(dict(g=int(g),ids=ids,idx=idx,normal=normal0,tangent=v,half=half,depths=depths,
        low=lo,high=hi,backing=solid,source=origins.reshape(2,-1,3)[k]))
 return req
def study(d,l):
 a=asset(P(d),K,l);c=defaultdict(list)
 for r in plans(a):
    dep=r['depths'];near=np.isfinite(dep)
    bins=tuple(zip(*np.unique(np.round(dep[near],3),return_counts=True)))
    c[len(r['idx']),round(r['half'],4),bins].append(r['g'])
 for (size,x,ds),gs in c.items():
    print(len(gs),'of',size,'first',gs[0],'r',x,'dist',' '.join('%.4g×%d'%t for t in ds))
if __name__=='__main__':study(sys.argv[1],int(sys.argv[2]))
def seat(d,out,l):
    a=asset(P(d),K,l);p=a.p.copy();records=[]
    for r in plans(a):
        depth=r['depths'];mask=np.isfinite(depth);g=r['g']
        assert mask.sum()>=13,g
        z=float(np.median(depth[mask]));n=r['normal'];ids=r['ids'];points=r['source']
        assert min(abs(z-x)for x in [.11,.12,.13,.17])<.00017,g
        si=r['backing'];f,dist,_=si.cast(points,np.tile(-n,(len(points),1)))
        assert np.all(f>=0)and abs(dist-z).max()<.00025,(g,z,dist)
        rear=ids[abs((p[ids]-points[0])@n+r['half'])<.00019]
        assert len(rear)>0
        initial=p[rear].copy()
        # An 80 μm seating tolerance against the measured course, with no movement to the projecting face.
        p[rear]-=(((p[rear]-points[0])@n+z+.00008)[:,None])*n
        assert np.max(np.linalg.norm(p[rear]-initial,axis=1))<.132
        assert np.max(abs((p[rear]-points[0])@n+z+.00008))<1e-6
        records.append(dict(first=g,half=r['half'],backing_m=z,axis=n.tolist(),points=len(rear),
            sample_min=float(dist.min()),sample_max=float(dist.max()),front_samples=int(mask.sum())))
    assert len(records)==[173,58][l]
    # A corner of the north return interpolated in double precision falls
    # 0.11 micrometres beyond the matching jamb. Conform only that edge.
    select=(abs(p[:,0]-8.59860039)<.0000002)&(abs(p[:,1]-5.985700)<.0000002)
    assert len(np.unique(p[select],axis=0))==4
    assert np.all(p[select,1].astype('f4')==p[select,1].max())
    p[select,1]=p[select,1].max()
    result=relocate(a,p,out/'edits')
    savej(out/'records'/(K+f'-{l}.json'),dict(rails=records,relocation=result))
    print(l,len(records),result,flush=True)
