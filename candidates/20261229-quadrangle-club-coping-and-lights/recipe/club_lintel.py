"""Restore the recessed channel and coping at the exact tip of the north projection."""
from covered_solid import *
from club_bay import sidewall
from club_joint import match
from layer_sweep import texture_a
from precision import overlap
from building_parts import soup
from visibility import Wgrid
K='Chicago/QuadrangleClub'
def retire(a,alpha):
    data=[]
    for i,h in [(92,17),(98,17),(104,32),(110,47)]+[(i,i+12) for i in range(236,396,20)]:
        g=a.groups[i]
        ix=g[normal(a.tri[g])[:,2]*(-1 if i<200 else 1)>.99999]
        assert len(ix)==2
        data.append(covered(a,h,ix,alpha))
    for h,f in [(32,43),(47,58)]:data.append(covered(a,h,[f],alpha,True))
    return data
from scipy.spatial import cKDTree
def ring(h,y,z):
    return np.array([[-h,13.5-y,z],[h,13.5-y,z],[h,13.5+y,z],[-h,13.5+y,z]],float)
def shell(a,m):
    # Reuse the four existing attachment edges exactly as exported.
    corners=a.tri[[10,11,12,13,132,133,134,135]].reshape(-1,3)
    dist,idx=cKDTree(corners).query(ring(5.,.6,12.4))
    assert dist.max()<.000012
    lip=m.tri[m.groups[2025]];bridge=m.tri[m.groups[2011]];sill=m.tri[m.groups[2005]]
    assert np.allclose(np.array(bounds(lip)),[[-5.06,12.84,13.115],[5.06,14.16,13.245]],atol=.00001,rtol=0.)
    assert np.allclose(bounds(bridge),[[-5.,12.91,12.4],[5.,13.33,13.12]],atol=.00001,rtol=0.)
    assert abs(sill[:,:,2].max()-12.57)<.00001
    # Verify both original rim loops as closed rectangles.
    poly=sh.union_all(sh.polygons(lip[normal(lip)[:,2]>.9999,:,:2]),grid_size=.0001)
    assert poly.symmetric_difference(sh.Polygon(ring(5.06,.66,0.)[:,:2],holes=[ring(4.5,.10,0.)[:,:2]])).area<.000001
    bands=[corners[idx],ring(5.,.59,13.115),ring(5.06,.66,13.115),ring(5.06,.66,13.245),
        ring(4.50,.10,13.245),ring(4.50,.10,13.115),ring(4.57,.17,13.115),ring(4.57,.17,12.57)]
    spec=[[2011,2051,2079,2039],[2025],[2025],[2025],[2025],[2025],[2011,2051,2079,2039],[2005]]
    for level,(u,v) in enumerate(zip(bands,bands[1:])):
        for s in range(4):
            r=(s+1)%4
            t=np.array([[u[s],u[r],v[s]],[u[r],v[r],v[s]]])
            yield level,s,t,spec[level]
    yield 7,0,bands[-1][[[0,1,2],[0,2,3]]],spec[7]
def make(d,out):
    a=asset(d,K,2);m=asset(d,K,1)
    info=retire(a,texture_a(d,K,2))
    base=list(map(int,a.group(69,63,70,62)))
    delete=base+sum([r['removed']for r in info],[])
    assert len(set(delete))==56
    delete+=list(range(400,420))
    keep=np.delete(a.q,delete,axis=0)
    charts=Spare(a,np.vstack([keep,a.q[406:408]]),1024,guard=3)
    side,Tb,Qb=sidewall(a,m,charts)
    source=list(shell(a,m))
    records=[]
    def project(i,s,t,groups):
        q=normal(t)
        assert (q@q[0]>.999999).all()
        axis=int(abs(q[0]).argmax());n=np.eye(3)[axis]*np.sign(q[0,axis])
        ix=m.group(*groups);ix=ix[normal(m.tri[ix])@n>.99999]
        assert len(ix)
        plane=m.tri[ix,:,axis].mean(1)
        ref=t[:,:,axis].mean()
        allowed=.025 if i==0 else .012
        use=ix[abs(plane-ref)<allowed]
        assert len(use),(i,s,ref,plane)
        mesh=soup(m.tri[use])
        lo,hi=bounds(t);axes=np.argsort(-(hi-lo))
        assert axis==axes[2],(lo,hi)
        axes=axes[:2];dims=(hi-lo)[axes]
        param=(t[:,:,axes]-lo[axes])/dims
        def mapper(u,v,M,w,h):
            p=np.tile(lo,(len(u),1))
            p[:,axes]+=np.c_[u,v]*dims
            p[:,axis]=ref
            ids,L,b=mesh.cast(p+.05*n,np.broadcast_to(-n,p.shape))
            ok=(ids>=0)&(L<.08)
            wgt=Wgrid(11);dots=(wgt@t).reshape(-1,3)
            f,g,_=mesh.cast(dots+.05*n,np.broadcast_to(-n,dots.shape))
            assert (f>=0).mean()>.966,(i,s,(f>=0).mean())
            assert ok.any(),(i,s)
            # Complete the rectangular gutter only by nearest points from
            # the same piece of stone, never an adjacent material or the well.
            x=np.arange(len(p));x[~ok]=x[ok][cKDTree(p[ok]).query(p[~ok])[1]]
            data=material(m,use[ids[x]],b[x],M)
            if data['BaseColor'].shape[1]==4:assert data['BaseColor'][:,3].min()==255
            records.append(dict(row=i,side=s,donors=use.tolist(),samples=len(f),hit=int((f>=0).sum()),
                                max_plane_delta_mm=round(float(abs(.05-g[f>=0]).max()*1000.),5)))
            return data
        sizes=[(max(7,int(dims[0]*scale+.5)),max(5,int(dims[1]*scale+.5))) for scale in [17,14,12,10,8,6,5,4,3,2,1]]
        return charts.add('wall%d-%d'%(i,s),t,param,sizes,mapper)
    # Reserve long strips first.
    tiles={}
    for i,s,t,groups in sorted(source,key=lambda r:-np.ptp(r[2].reshape(-1,3),axis=0).max()):
        tiles[i,s]=project(i,s,t,groups)
    T=np.vstack([t for i,s,t,g in source]);Q=np.vstack([tiles[i,s]for i,s,t,g in source])
    z=topology(T.reshape(-1,3),np.arange(len(T)*3).reshape(-1,3),.00001)
    assert z['open_edges']==4 and sum(z.values())==4,z
    coat,Tc,Qc,joins=match(a)
    delete+=coat;keep=np.delete(a.q,delete,axis=0)
    T=np.vstack([T,Tb,Tc]);Q=np.vstack([Q,Qb,Qc])
    assert not any(unsafe(Q))
    for typ in ['f4','f2']:
        u=overlap(np.vstack([keep,Q]).astype(typ).astype('f8'))
        assert not u['pairs_gt_1e_minus_9'],u
    f=a.write(out/'edits',delete,T,Q,flat(T),sections=[0]*len(T))
    tex=charts.save(out/'edits')
    savej(out/'records'/K/'coping.json',dict(joins=joins,bay=side,replaced=base,retired=info,faces=f,topology=z,sources=records,paint=tex))
    print(K,f['after'],f['delta_bytes'],flush=True)
if __name__=='__main__':make(*map(P,sys.argv[1:3]))
