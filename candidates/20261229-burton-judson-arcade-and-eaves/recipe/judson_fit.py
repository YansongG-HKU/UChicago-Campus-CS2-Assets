"""Measure both covered passages, all panel boundaries, visible backs and the height field after Blender."""
from seat_report import *
from grade_strata import compare as grade
from layer_sweep import sweep
from visibility_street import exposure
from plane_clip import crossings,sign_ok
from glass_metrics import measure
from judson_ends import K
from surface import topology
def passages(m):
    result=[]
    for x,X in [(-38.,-31.4),(31.2,35.6)]:
        p=xy(x+.25,X-.25,25.63,35.37,1.,n=169,m=149)
        f,h,_=m.cast(p,np.broadcast_to([0.,0.,1.],p.shape))
        z=h+1.
        assert np.isfinite(z).all()
        result.append(dict(n=len(z),ceiling_6350=int(sum(abs(z-6.35)<.00002)),
           z_m=np.round(np.percentile(z,[0,25,50,75,100]),6).tolist()))
    return result
def check_layer(d,l):
    m=readmesh(d,K,l);w=readmesh(d,K,l,'_Win')
    cuts,curved=crossings(m,w)
    q=w.uv.astype('f8')
    assert sign_ok(q)
    uv,half=measure(q),measure(q.astype('f2').astype('f8'))
    assert not any(t['small'] or t['intersections']for t in [uv,half])
    return dict(body=len(m.t),windows=len(w.t),lo_hi_m=np.round(bounds(m.tri),7).tolist(),
         panels=near_window(m,w),cut_groups=len(cuts),non_planar=len(curved),
         length_m=round(sum(cuts.values()),6),uv=uv,half=half,passages=passages(m))
def verify(d,e):
    r={}
    for tag,root in [('before',d),('after',e)]:
        layers=[check_layer(root,l)for l in range(3)]
        m=readmesh(root,K,2)
        p=test(m)
        views=sweep(root,K,2,N=603,m=19,angles=(.4,1.5,5.,15.,35.,65.,86.))['summary']
        reg=sweep(root,K,2)['summary']
        side=check_sides(m,584,18,(.21,1.,8.,28.,55.,84.))
        f,b=exposure(m,np.arange(len(m.t)),n=9,num=36)
        soils=grade(root,K)
        r[tag]=dict(levels=layers,grade=soils,views133=views,views60=reg,views108=side,
           front_and_back=[int(sum(f)),int(sum(b))],topology=topology(m.p,m.t,1.e-5),
           planar_pairs={k:[v['count'],round(float(v['pairwise_m2']),6)] for k,v in p.items()},
           unconnected=len(loose(m)[1]),
           full=row(evidence(root,K,N=512,top_N=1536,street=(1.,7.,23.),naz=12)))
        print(tag,views,reg,side['backs'],r[tag]['front_and_back'],r[tag]['planar_pairs'],r[tag]['full'],flush=True)
        if tag=='after':
            assert all(not v['cut_groups']and not v['non_planar']and not v['panels']['miss_or_over_1m']
                     and not v['panels']['edges']['interior']for v in layers)
            assert all(rec['ceiling_6350']==rec['n'] for rec in layers[-1]['passages'])
            assert not any([views['visible'],reg['visible'],side['backs'],p['same']['count'],r[tag]['unconnected']])
            assert len(m.t)<=500
            assert soils['changes']['02']['above1m_abs_m2']<r['before']['grade']['changes']['02']['above1m_abs_m2']
            assert soils['changes']['02']['lost_support_m2']+soils['changes']['02']['new_support_m2']<.12
    for l in range(2):
        a,b=[readmesh(v,K,l)for v in (d,e)]
        assert np.array_equal(a.tri,b.tri)and np.array_equal(a.uv,b.uv)
    return json.loads(json.dumps(r))
