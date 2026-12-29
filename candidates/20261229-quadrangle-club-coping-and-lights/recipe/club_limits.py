"""Check only the permitted local landing and frame changes against the loaded baseline."""
from solid_audit import *
from club_reveal import station
from club_walk import approach
from geo import asset
from grade_witness import xy
def club_windows_check(d,k,l,old=None):
    m=readmesh(d,k,l);w=readmesh(d,k,l,'_Win')
    cuts,curve=crossings(m,w)
    q=w.uv.astype('f8')
    uv=[measure(q.astype(v).astype('f8')) for v in ('f4','f2')]
    assert sign_ok(q) and all(u['small']==u['intersections']==0 for u in uv)
    s=dict(body=len(m.t),windows=len(q),local_m=np.round(bounds(m.tri),6).tolist(),sections=len(cuts),
           curved=len(curve),length_m=round(sum(cuts.values()),7),uv=uv,planes=near_window(m,w))
    if old is None:return s
    assert not cuts and not curve and not s['planes']['edges']['interior'] and not s['planes']['miss_or_over_1m'],(l,s)
    prior=readmesh(old,k,l,'_Win')
    ref=readmesh(old,k,l)
    if l<2:
        b,pp,ids,ends=station(ref)
        assert len(pp)==32 and len(ids)==64 and len(b)==16
        drops,_,_,_=approach(asset(old,k,l))
        copied=ref.p.copy()
        copied[pp]=ends
        expected=np.delete(copied[ref.t],drops,axis=0)
        assert len(m.t)==len(expected)+11
        assert abs(m.tri[:len(expected)]-expected).max()<.00001
        assert np.array_equal(m.uv[:len(expected)],np.delete(ref.uv,drops,axis=0))
    # Verify all retained window triangles against the preceding version, looking
    # at a 0.75 mm neighbourhood along the independent old plane normals.
    w0=Wgrid(12)
    p=(w0@w.tri).reshape(-1,3);n=np.repeat(w.n,len(w0),axis=0)
    f,h,b=prior.cast(p+.00075*n,-n)
    valid=(f>=0)&(abs(h-.00075)<.000032)&((prior.n[f]*n).sum(1)>.999999)
    err=abs(np.einsum('nij,ni->nj',prior.uv[f],b)-(w0@q).reshape(-1,2)).max(1)
    s['retention']=dict(samples=len(p),unpaired=int(sum(~valid)),max_uv=round(float(err[valid].max()),10),
            max_plane_um=round(float(abs(h[valid]-.00075).max()*1.e6),5))
    assert valid.all()and err.max()<.000008,(k,l,s['retention'])
    return s
def joints(d,k,l):
    m=readmesh(d,k,l)
    def probe(p,n,depth):
        f,h,_=m.cast(p,np.broadcast_to(n,p.shape))
        ok=(f>=0)&(abs(h-depth)<.00002)&((m.n[f]*n).sum(1)<-.98)
        return dict(samples=len(p),outside=int((~ok).sum()),minimum_distance_m=round(float(h[f>=0].min()),7) if (f>=0).any()else None)
    result={'approach':probe(xy(-.9,.9,14.11,15.19,1.,121,129),[0.,0.,-1.],.08)}
    if l<2:
        q=np.concatenate([xy(a,b,13.64,14.099,1.,63,91)for a,b in [(.04,.9),(-.9,-.04)]])
        result['inset']=probe(q,[0.,0.,-1.],.08)
    ids=station(m)[0]
    assert len(ids)==(16 if l<2 else 8)
    samples=[];dirs=[];ds=[]
    for i in ids[::2]:
        lo,hi=np.array(bounds(m.tri[i]))
        for j in (1,2):
            for sign in (-1.,1.):
                p=np.tile((lo+hi)*.5,(61,1));p[:,0]=-20.518
                p[:,3-j]=np.linspace(lo[3-j]+.02,hi[3-j]-.02,61)
                n=np.zeros_like(p);n[:,j]=sign
                samples.append(p);dirs.append(n);ds.extend([.5*(hi[j]-lo[j])]*len(p))
    result['rear']=probe(np.concatenate(samples),np.concatenate(dirs),np.array(ds))
    return result
