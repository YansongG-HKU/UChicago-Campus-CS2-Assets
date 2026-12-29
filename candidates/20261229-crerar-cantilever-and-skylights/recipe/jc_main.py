"""Preserve the window bays and assembly profiles. Use the actual glass and cladding as stops."""
from geo import *
from jc_nodes import node
from support_scan import clusters
from surface import topology
from building_parts import soup
from planeaudit import test
from precision import orient
from rays import bary
import shapely as sh
C='Chicago/JohnCrerarLibrary'
def units(a):
    T=a.tri;G=group(a);N=normal(T)
    other=np.unique(G[np.max(abs(N),1)<.9999999])
    loc=np.flatnonzero(~np.isin(G,other))
    R=np.rint(T[loc]*1e4).astype('i4')
    n=N[loc].round().astype('i4')
    D=defaultdict(list)
    for i,r,lo,hi,t in zip(loc,R,R.min(1),R.max(1),n):
        D[tuple(np.r_[lo,hi,t])].append(i)
    assert all(len(x)==2 for x in D.values())
    assert not (np.minimum(abs(R-R.min(1)[:,None]),abs(R-R.max(1)[:,None]))!=0).any()
    return D,R,n,loc

def place(a,d):
    G=group(a)
    glass=readmesh(d,C,0,'_Gls');group(glass)
    labels=tags(a.tri,(.001,))[0]
    main=Counter(labels).most_common(1)[0][0]
    structure=soup(a.tri[labels==main])
    record=[]
    assert len(np.unique(labels))==72
    for c in sorted(set(labels)-{main}):
        ix=np.flatnonzero(labels==c)
        t=a.tri[ix];lo,hi=bounds(t)
        assert len(ix)==12 and len(set(G[ix]))==1
        sign=np.sign(lo[0]);n=np.array([sign,0,0])
        start=(hi+lo)*.5-n*(hi[0]-lo[0])*.5
        span=(hi-lo)*.499
        offsets=np.linspace(-1,1,27)
        probe=start+np.stack(np.meshgrid([0],offsets*span[1],offsets*span[2]),-1).reshape(-1,3)
        s=hi[2]>9
        obs=structure if s else glass
        face,gap,w=obs.cast(probe,np.broadcast_to(-n,probe.shape))
        assert (face>=0).all() and (obs.n[face]@n>.999).all()
        goal=round(float((start[0]-sign*np.median(gap))),4)
        if s:
            assert abs(goal-(18.8976 if sign>0 else -22.2504))<.00002 and np.max(abs(gap-.002))<.00002
            q=t[:,:,0]
            q[abs(q-start[0])<.00001]=goal
        else:
            assert abs(goal-15.5223)<.00002 and np.max(abs(gap-.255))<.00002
            assert np.max(abs((hi-lo)-[.035,.035,1.]))<.00001
            # Retain the 35 x 35 mm bar as an applied detail. No inferred mounting hardware.
            t[:,:,0]+=goal-start[0]
        record.append(dict(source=int(G[ix][0]),component='limestone strip' if s else 'door pull',before=lo.tolist(),size=(hi-lo).tolist(),
            target='wall' if s else 'glass',rays=len(gap),initial_gap_mm=(1000*np.array([gap.min(),gap.max()])).round(5).tolist(),rear_x_m=goal))
        a.tri[ix]=t
    assert sum(x['target']=='glass'for x in record)==4
    return record
def grid(D):
    rows=np.array(list(D),'i4')
    dims=[np.unique(np.r_[rows[:,i],rows[:,i+3]])for i in range(3)]
    u=np.array([len(t)for t in dims])
    ranges=np.stack([np.searchsorted(dims[i%3],rows[:,i])for i in range(6)],1)
    k=0
    S=np.zeros(u,dtype='i2')
    for v,r in zip(rows,ranges):
        s=v[6+k]
        if not s:continue
        assert r[k]==r[k+3]
        S[r[0],r[1]:r[4],r[2]:r[5]]-=s
    S.cumsum(axis=0,out=S,dtype='i2')
    assert S.min()==0 and (S[-1,:,:]==0).all() and S.max()<100
    # The paired jambs share a single internal face. Sweep X and independently
    # sweep Z. Keep the skin only if both axes certify the same occupied volume.
    Z=np.zeros_like(S)
    for v,r in zip(rows,ranges):
        if v[8]:Z[r[0]:r[3],r[1]:r[4],r[2]]-=v[8]
    Z.cumsum(axis=2,out=Z,dtype='i2')
    assert Z.min()==0 and (Z[:,:,-1]==0).all() and np.array_equal(S>0,Z>0)
    return S>0,rows,ranges,dims
def surface(mask,x,y):
    # Strip runs are joined exactly before triangulation to avoid artificial stations.
    tag=np.diff(mask.astype('i1'),axis=1,prepend=np.zeros((len(mask),1),'i1'),append=np.zeros((len(mask),1),'i1'))
    a,b=np.where(tag==1);c,e=np.where(tag==-1)
    assert (a==c).all()
    pairs=sh.box(x[a],y[b],x[a+1],y[e])
    poly=sh.coverage_union_all(pairs) if len(pairs)==1 else sh.union_all(pairs)
    poly=poly.simplify(0.)
    area=((x[a+1]-x[a]).astype('i8')*(y[e]-y[b])).sum()
    assert poly.is_valid and abs(poly.area-area)<.01
    return poly
def facets(shape):
    T=sh.constrained_delaunay_triangles(shape)
    ys=sh.get_coordinates(T).reshape(-1,4,2)[:,:3]
    assert len(ys)and abs(abs(orient(ys)).sum()*.5-shape.area)<max(1.e-4,shape.area*1.e-10)
    return ys
def flatten(t,ax,point,side):
    xyz=np.zeros((len(t),3,3))
    xyz[:,:,(ax+1)%3]=t[:,:,0];xyz[:,:,(ax+2)%3]=t[:,:,1];xyz[:,:,ax]=point
    inv=orient(t)*side<0.
    xyz[inv]=xyz[inv,::-1]
    return xyz*1.e-4,inv
def project_uv(a,ix,ax,x,poly):
    other=((ax+1)%3,(ax+2)%3)
    pairs=np.rint(a.tri[ix]*1.e4)
    plain=pairs[:,:,other];old=a.q[ix]
    U=np.c_[plain.reshape(-1,2),np.ones(6)]
    mat=np.linalg.lstsq(U,old.reshape(-1,2),rcond=None)[0]
    error=float(np.max(abs(U@mat-old.reshape(-1,2))))
    def project(t,q):
        T,rev=flatten(t,ax,x[ax],x[6+ax])
        q[rev]=q[rev,::-1]
        return T,q
    if error<1.e-6:
        t=facets(poly)
        T,Q=project(t,t@mat[:2]+mat[2])
        return T,Q,error,0
    parts=[]
    for i in (0,1):
        r=sh.intersection(poly,sh.Polygon(plain[i]))
        if r.area<.00001:continue
        shapes=[v for v in sh.get_parts(r)if v.area>0]
        for shape in shapes:
            t=facets(shape)
            s=bary(np.broadcast_to(plain[i],(len(t)*3,3,2)),t.reshape(-1,2)).reshape(-1,3,3)
            assert np.min(s)>-1.e-6
            parts.append(project(t,s@old[i]))
    t,q=[np.vstack(x)for x in zip(*parts)]
    return t,q,0.,1
def outer(a):
 D,R,ns,loc=units(a);keys=list(D);G=group(a)
 valid,r,regions,dims=grid(D)
 lengths=(r[:,3:6]-r[:,:3]).astype('f8')
 areas=np.maximum(lengths,1.).prod(1)
 order=np.argsort(areas,kind='stable')
 panels=[];uv=[];owners=[];note=Counter();max_err=0.
 for axis in range(3):
    other=((axis+1)%3,(axis+2)%3)
    vv=valid.transpose(axis,*other)
    edges=np.diff(vv,axis=0,prepend=np.zeros_like(vv[:1])).astype(bool)
    for sign in (1,-1):
        used=np.zeros_like(edges)
        for k in order:
            x=keys[k]
            if x[6+axis]!=sign:continue
            row=regions[k];ix=D[x]
            i=row[axis];sl=tuple(slice(row[q],row[q+3])for q in other)
            live=edges[i][sl]
            tag=vv[i][sl]
            keep=(tag if sign<0 else ~tag)&live
            existing=used[i][sl]
            if existing.all():note['duplicate']+=1;continue
            if not keep.any():
                note['hidden']+=1;continue
            take=~existing
            existing[:]=True
            live[keep]=False
            if take.all():t=a.tri[ix].round(4);q=a.q[ix];note['whole']+=1
            else:
                s=surface(take,*[dims[q][row[q]:row[q+3]+1]for q in other])
                t,q,error,cut=project_uv(a,ix,axis,x,s)
                max_err=max(error,max_err);note['cut']+=1;note['chart_splits']+=cut
            panels.append(t);uv.append(q);owners.extend([int(G[ix[0]])]*len(t))
    assert not edges.any(), (axis,int(edges.sum()))
 t=np.vstack(panels);Q=np.vstack(uv);o=np.array(owners)
 src=np.flatnonzero(~np.isin(np.arange(len(a.t)),loc))
 meta=dict(note,source_triangles=len(loc),result_triangles=len(t),station_error_m=np.max(abs(R*1.e-4-a.tri[loc])),max_chart_error=max_err)
 return t,Q,o,src,meta
def primary(d,out):
    for l in (0,1):
        a=asset(d,C,l)
        seats=place(a,d) if not l else []
        t,q,o,src,meta=outer(a)
        t=np.vstack([t,a.tri[src]]);q=np.vstack([q,a.q[src]])
        t,q,owners,meta["joins"]=node(t,q,np.r_[o,group(a)[src]])
        t,q,owners,meta["pillar"]=node(t,q,owners,True)
        h=np.linalg.norm(np.cross(t[:,1]-t[:,0],t[:,2]-t[:,0]),axis=1)
        assert h.min()>.0000001
        for u in ('f2','f4'):
            v=orient(q.astype(u).astype('f8'))
            assert not ((v*orient(q)<=0)|(abs(v)<2.e-9)).any()
        m=soup(t)
        glas=readmesh(d,C,l,'_Gls')
        contacts=clusters(np.vstack((m.tri,glas.tri)),(.001,))[0]
        pairs=test(m)
        print(l,meta,len(m.tri),pairs['same']['count'],contacts['above'],flush=True)
        assert not pairs['same']['count'] and not contacts['above']
        # All original opaque faces were flat. Do not average adjacent planes.
        axis=np.rint(normal(t)*1.e5).astype('i8')
        sections=np.unique(np.c_[owners,axis],axis=0,return_inverse=True)[1].ravel()
        changed=a.write(out/'edits',np.arange(len(a.t)),t,q,flat(t),sections=sections,eps=1.e-8)
        savej(out/'records'/('body'+str(l)+'.json'),dict(grid=meta,moved=seats,edit=changed))
