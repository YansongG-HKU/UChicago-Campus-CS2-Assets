"""Restore the ledge below the alpha-cut battlements from the matched middle mesh."""
from free_tile import *
from scipy.spatial import ConvexHull
from precision import overlap
from planeaudit import test
from roof_atlas import weights
SPECS={'Chicago/HutchinsonCommons':(15.44,[20,168]),
       'Chicago/MandelHall':(15.34,[184,196]),
       'Chicago/MitchellTower':(33.84,[224,454,466,478])}
def buried(a):
    cuts=[];log=[]
    for start,spire in [(224,254),(228,282),(454,282),(458,310),(466,310),(470,338),(478,338),(482,254)]:
        ids=np.arange(start,start+2)
        cap=a.tri[ids].reshape(-1,3);shell=a.tri[a.groups[spire]]
        hull=ConvexHull(np.unique(shell.reshape(-1,3),axis=0))
        n=normal(shell)
        # Complete convex enclosure. Test every face and ensure positive clearance at all four corners.
        u=hull.equations
        assert len(shell)==28 and abs(np.einsum('ij,ij->i',n,shell[:,0]-hull.points.mean(0))).min()>.1
        assert np.max((shell.reshape(-1,3)@n.T)-(shell[:,0]*n).sum(1))<.00001
        assert abs(np.sum(np.einsum('ij,ij->i',shell[:,0],np.cross(shell[:,1],shell[:,2])))/6.-hull.volume)<.00008
        margin=-np.max(cap@u[:,:3].T+u[:,3])
        assert margin>.01,(start,spire,margin)
        log.append(dict(caps=ids.tolist(),host=spire,minimum_clearance_mm=round(float(margin*1000),5)))
        cuts.extend(ids.tolist())
    return cuts,log
def strip(a,b,tiles,group0,height):
    ids=a.groups[group0]
    s=a.tri[ids]
    top=s[normal(s)[:,2]>.99999].copy()
    assert len(top)==2 and np.ptp(top[:,:,2])<.00004
    h=top[:,:,2].mean()
    assert abs(h-height-.61)<.00006
    low,high=bounds(top)
    i=np.argmax((high-low)[:2]);j=1-i
    # Project into a verified contiguous horizontal top in the source, leaving corner meeting pieces alone.
    norm=normal(b.tri)
    use=(norm[:,2]>.99999)&(abs(b.tri[:,:,2]-height).max(1)<.00006)&(np.ptp(b.tri[:,:,i],axis=1)>2.)
    use&=abs(b.tri[:,:,j].mean(1)-low[j])<.6
    ix=np.flatnonzero(use)
    assert len(ix)>=2
    source=b.tri[ix];lo,hi=bounds(source)
    assert .34<(hi-lo)[j]<.45
    assert lo[i]<low[i]+.025 and hi[i]>high[i]-.025
    assert abs(hi[2]-lo[2])<.00008
    # Use the measured merlon width for distant cutouts. Preserve the original stone cap and its cutout texture.
    top[:,:,2]=height
    params=(top[:,:,[i,j]]-low[[i,j]])/(high-low)[[i,j]]
    if i:params[:,:,1]=1.-params[:,:,1]
    proxy=Mesh(b.p,b.t[ix])
    def sampler(u,v,M,w,h):
        p=np.zeros((len(u),3));p[:,2]=height+.08
        p[:,i]=np.clip(low[i]+(high[i]-low[i])*u,lo[i]+.005,hi[i]-.005)
        p[:,j]=lo[j]+((1.-v)if i else v)*((hi-lo)[j]-.02)+.01
        f,D,bary=proxy.cast(p,np.broadcast_to([0.,0.,-1.],p.shape))
        assert (f>=0).all() and np.max(abs(D-.08))<.00007,(group0,(f<0).sum(),lo,hi)
        data=material(b,ix[f],bary,M)
        if data['BaseColor'].shape[1]==4:assert data['BaseColor'][:,3].min()>=245
        return data
    scale=(high-low)[i]
    choices=[(max(28,int(scale*r)),boost) for r,boost in ((12,7),(10,6),(8,5),(7,5),(6,4),(5,4),(4,4),(3,4),(2.5,4),(2,4),(1.7,3),(1.25,3))]
    tex=tiles.add('ledge-'+str(group0),top,params,choices,sampler)
    log=dict(group=group0,source=ix.tolist(),control=height,source_extents=rounded([lo,hi]),target_extents=rounded(bounds(top)))
    return top,tex,log

def pair(a,tiles,group0):
    # Preserve both member centre lines. A single alpha card replaces two coplanar cards.
    ids=a.group(group0,group0+2)
    assert len(ids)==4
    t=a.tri[ids];lo,hi=bounds(t)
    assert hi[0]-lo[0]<.00001 and abs((hi[2]-lo[2])-6.59)<.01
    assert (normal(t)*normal(t)[0]).sum(1).min()>.999999
    left=t[:2];right=t[2:]
    u0,u1=bounds(left);v0,v1=bounds(right)
    assert abs(v1[1]-hi[1])<.0001 and abs(v1[1]-v0[1]-.115)<.00003
    width=(u1[1]-lo[1])/(hi[1]-lo[1])
    assert .095<width<.1 and abs((hi[1]-v0[1])/(hi[1]-lo[1])-width)<.0001
    new=t[:2].copy()
    new[:,:,1][abs(new[:,:,1]-u1[1])<.0001]=hi[1]
    param=(new[:,:,[1,2]]-lo[[1,2]])/(hi-lo)[[1,2]]
    def sampler(u,v,M,w,h):
        choose=np.where(u<.5,0,1)
        x=np.clip(np.where(choose==0,u/width,1.-(1.-u)/width),.001,.999)
        y=np.clip(v,.001,.999)
        one=param[0];two=param[1]
        def bary(tri):
            q=(np.column_stack([x,y])-tri[0])@np.linalg.inv(tri[1:]-tri[:1])
            return np.c_[1.-q.sum(1),q]
        A=bary(one);B=bary(two);use=np.min(A,1)>=-1.e-5
        baryc=np.where(use[:,None],A,B)
        assert baryc.min()>-.0001
        data=material(a,ids[choose*2+(~use).astype('i4')],baryc,M)
        assert data['BaseColor'][:,3].min()>=252
        # Centre the opacity threshold on the measured member edges.
        assert abs(w*width-8.)<.03
        alpha=(np.minimum(u,1.-u)*w<8.).astype(float)
        data['BaseColor'][:,3]=encode(255*alpha)
        return data
    tex=tiles.add('paired-bars-'+str(group0),new,param,[(82,73)],sampler)
    return new,tex,dict(members=ids.tolist(),width_ratio=round(float(width),7),extents=rounded([lo,hi]))
def align(a,b,height,groups):
    from seat_attach import revise
    p=a.p.copy();info=[]
    for start in groups:
        fs=a.groups[start]
        lo,hi=bounds(a.tri[fs])
        i=int(np.argmin(hi[:2]-lo[:2]))
        mark=(lo[i]+hi[i])*.5
        ix=np.flatnonzero((normal(b.tri)[:,2]>.99999)&(abs(b.tri[:,:,2]-height-.61).max(1)<.00006)&(abs(b.tri[:,:,i].mean(1)-mark)<.6))
        assert len(ix)>=12
        r=b.tri[ix,:,i]
        left=r.min(1);right=r.max(1)
        assert max(np.ptp(left),np.ptp(right),abs((right-left)-.48).max())<.00002
        pts=np.unique(a.t[fs]);assert np.array_equal(np.flatnonzero(np.isin(a.t,pts).any(1)),np.sort(fs))
        assert np.max(np.minimum(abs(a.p[pts,i]-lo[i]),abs(a.p[pts,i]-hi[i])))<.00001
        p[pts,i]=np.where(a.p[pts,i]<mark,left.mean(),right.mean())
        info.append(dict(group=start,axis=i,controls=ix.tolist(),before_m=rounded([lo[i],hi[i]]),after_m=rounded([left.mean(),right.mean()])))
    revise(a,p)
    return info
def build(d,k,out):
    a=asset(d,k,2);b=asset(d,k,1)
    h,g=SPECS[k]
    removed=[];log={}
    if k.endswith('MitchellTower'):log['before_within_spires']=buried(a)[1]
    log['alignment']=align(a,b,h,g)
    if k.endswith('MitchellTower'):
        removed,log['enclosure']=buried(a)
    bars=[342,422]if k.endswith('MandelHall') else []
    for start in bars:removed.extend(a.group(start,start+2).tolist())
    keep=~np.isin(np.arange(len(a.t)),removed)
    tiles=Spare(a,a.q[keep],1024,5)
    parts=[];coords=[];owners=[]
    for kind,items in [('bars',bars),('ledge',g)]:
      log[kind]=[]
      for first in items:
        t,q,rec=strip(a,b,tiles,first,h)if kind=='ledge'else pair(a,tiles,first)
        log[kind].append(rec)
        parts.extend(t);coords.extend(q);owners.extend([first]*len(t))
    t=np.array(parts);q=np.array(coords)
    coord=np.vstack([a.q[keep],q])
    for u in ['f2','f4']:
        n=overlap(coord.astype(u).astype('f8'))['pairs_gt_1e_minus_9']
        assert not n,(n,k)
    assert len(coord)<=500
    log['output']=a.write(out/'edits',removed,t,q,flat(t),sections=owners,eps=1.e-8)
    log['material']=tiles.save(out/'edits')
    savej(out/'records'/k/'caps.json',log)
    print(k,len(coord),[x['side']for x in log['material']['charts']],sum(x['delta']for x in log['material']['textures'].values()),flush=True)
if __name__=='__main__':
 for k in sys.argv[3:]or SPECS:build(P(sys.argv[1]),key(k),P(sys.argv[2]))
