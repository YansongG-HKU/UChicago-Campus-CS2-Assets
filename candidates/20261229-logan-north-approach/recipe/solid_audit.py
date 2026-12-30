"""Measure each returned parallax layer against its reference plane and texture chart."""
from seat_report import *
from plane_clip import crossings,sign_ok
from glass_metrics import measure
from surface import topology
from visibility import Wgrid
from layer_sweep import sweep
from visibility_street import exposure
from grade_strata import compare as grade
from precision import overlap
def read_windows(d,k,l,old=None):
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
        assert np.array_equal(m.tri,ref.tri) and np.array_equal(m.uv,ref.uv)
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
def collect(d,e,k,which):
    r={}
    for tag,root in [('before',d),('after',e)]:
        layers=[read_windows(root,k,l,d if root==e else None)for l in range(3)]
        m=readmesh(root,k,2)
        view=sweep(root,k,2,N=601,m=19,angles=(.4,1.5,5.,15.,35.,65.,86.))['summary']
        reg=sweep(root,k,2)['summary']
        f,b=exposure(m,np.arange(len(m.t)),n=8,num=28)
        planes=test(m)
        uv=[overlap(m.uv.astype(t).astype('f8'))for t in ('f4','f2')]
        assert not any(u['pairs_gt_1e_minus_9']for u in uv)
        data=r[tag]=dict(levels=layers,grade=grade(root,k),views133=view,views60=reg,far_uv=uv,
           opaque_front_back=[int(sum(f)),int(sum(b))],topology=topology(m.p,m.t,1.e-5),
           pairs={a:[q['count'],round(float(q['pairwise_m2']),7)] for a,q in planes.items()},
           unsupported=len(loose(m)[1]),local=which(root,root==e),
           full=row(evidence(root,k,N=512,top_N=1536,street=(1.,7.,23.),naz=12)))
        print(k,tag,view,reg,data['opaque_front_back'],data['unsupported'],data['full'],flush=True)
        if root==e:
            assert len(m.t)<=500 and not data['unsupported'] and not data['pairs']['same'][0]
    return json.loads(json.dumps(r))
