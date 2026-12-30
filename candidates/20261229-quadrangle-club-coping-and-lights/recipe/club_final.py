"""Check the actual imported roof, all retained lights and material-aware facing on the distant shell."""
from club_limits import club_windows_check,joints
from distance_proof import *
from club_lintel import K
from grade_witness import xy
from layer_sweep import texture_a
from palette import sample
from cross_ledger import scan as window_probe
from club_stations import stations,opaque
from below_views import located,summary
from actual_foot import alpha_grade
def profile(d,l,scale=1):
    m=readmesh(d,K,l);A=texture_a(d,K,l)
    if A is not None and scale>1:
        n=len(A)//scale
        A=np.rint(A.reshape(n,scale,n,scale).mean((1,3))).astype('u1')
    p=xy(-5.05,5.05,12.845,14.155,35.,380,77)
    i,h=opaque(m,A,p,[0.,0.,-1.],38.,side=False)
    f,z=opaque(m,A,p,[0.,0.,-1.],38.,side=True)
    well=(abs(p[:,0])<4.5)&(abs(p[:,1]-13.5)<.1)
    expected=np.where(well,12.57,13.245)
    hit=f>=0;dev=abs(35.-z-expected)
    return dict(samples=len(p),first_back=int(((i>=0)&(m.n[i,2]<0)).sum()),empty=int((~hit).sum()),
        outside_20um=int((dev>.00002).sum()),lip=int((~well&(dev<=.00002)).sum()),
        trough=int((well&(dev<=.00002)).sum()),max_error_on_hits_m=round(float(dev[hit].max()),8))
def textured_shell(r):
    from panel_alpha import alpha
    m,coverage=alpha(r,K,2)
    return dict(samples_per_triangle=512,count=len(m.t),minimum_opaque_share=float(coverage.min()),faces_with_cut=int((coverage<1.).sum()))
def verify(d,e):
    out={}
    for r in (d,e):
        u=status(r,K)
        compact(r.name,K,u)
        u.update(grade=grade(r,K),joints=[joints(r,K,l) for l in range(3)],lights=[club_windows_check(r,K,l,d if r==e else None)for l in range(3)],
            interfaces_all=[window_probe(r,K,l)for l in range(3)],
            coping=[profile(r,l) for l in range(3)],filtered=[profile(r,2,s) for s in [2,4,8]])
        note=out['before' if r==d else 'after']=u
        print(u['coping'],u['filtered'],flush=True)
        if r==e:
            assert all(q["outside"]==0 for v in u["joints"]for q in v.values())
            assert not any(x['first_back'] or x['outside_20um'] for x in u['coping']+u['filtered'])
            assert not any(v['visible']for v in u['views'].values())
            assert not any(v[0]for v in u['pairs'].values())
            assert not any(v for n,v in u['topology'].items()if n!='open_edges')
            assert not any(v['pairs_gt_1e_minus_9']for v in u['uv'])
            assert u['lights'][2]['body']<=500
            assert u['grade']['changes']['02']['lost_support_m2']<.02
        u['approach']={'levels':[stations(r,K,i) for i in range(3)],'distant_filtered':[stations(r,K,2,scale) for scale in (2,4,8)]}
        u['alpha_ground']=alpha_grade(r,K)
        u['nominal_shell_coverage']=textured_shell(r)
        u['body_only']=[summary(located(r,K,2)),summary(located(r,K,2,634,19,(.35,2.,9.,18.,37.,67.,84.)))]
        if r==e:
            for idx,v in enumerate(u['approach']['levels']):
                assert all(not q['lower']['outside'] for q in v['flight'])
                for name in ('foot','front','cap'):assert not v['posts'][name]['outside']
                assert all(not q['upper']['outside'] for q in v['flight'][1:])
            for v in [u['approach']['levels'][2]]+u['approach']['distant_filtered']:
                assert all(not q['upper']['outside'] for q in v['flight'])
                assert not v['posts']['void']['false'] and not v['posts']['cap']['outside']
                assert all(not q['body']['outside'] and not q['space']['false']for q in v['dormers'])
            print('Recovered local footprint',u['grade']['layers'][2]['downward_shelves'],flush=True)
    return json.loads(json.dumps(out))
if __name__=='__main__':savej(P(sys.argv[3]),verify(*map(P,sys.argv[1:3])))
