"""Measure reimported geometry at the stairs, windows, roof lights, crowns and end supports."""
from distance_proof import *
from bart_grade import sample,previous,alpha_grade
from bart_control import K,crown
from bart_probes import ribbons,returns
from cross_ledger import scan as window_probe
def correspondence(d,e):
    report=[]
    for l in range(3):
        a=readmesh(d,K,l,'_Win');b=readmesh(e,K,l,'_Win')
        assert len(a.t)==559 and len(b.t)==565
        p=Wgrid(12)
        x=(p@b.tri).reshape(-1,3);n=np.repeat(b.n,len(p),axis=0)
        f,h,bar=a.cast(x+n*.00085,-n)
        assert np.min(f)>=0 and np.min((n*a.n[f]).sum(1))>.99999
        err=abs(a.sample(f,bar)-(p@b.uv).reshape(-1,2)).max()
        eps=abs(h-.00085).max()
        assert err<.000008 and eps<.00003,(err,eps)
        q=readmesh(e,K,0,'_Win')
        assert np.array_equal(b.uv,q.uv) and abs(b.tri-q.tri).max()<.00003
        report.append(dict(level=l,rays=len(f),maximum_uv_error=round(float(err),9),maximum_plane_um=round(float(eps)*1.e6,4)))
    return report
def verify(d,e):
    out={}
    for tag,r in [('before',d),('after',e)]:
        u=out[tag]=status(r,K)
        compact(tag,K,u)
        u['alpha_ground']=alpha_grade(r,K)
        u['grade']=grade(r,K)
        u['interfaces_all']=[window_probe(r,K,l)for l in range(3)]
        u['controls']=[previous(r,l)for l in range(3)]
        u['footings']=[sample(r,l)for l in range(3)]
        u['filters']={str(s):dict(sides=ribbons(r,2,s),bases=sample(r,2,s),crown=crown(r,2,s)) for s in (1,2,4,8)}
        if tag=='after':
            u['returns']=returns(r)
            assert not u['returns']['back']['off']
            u['paired_windows']=correspondence(d,e)
            assert not u['clusters'] and not any(v[0]for v in u['pairs'].values())
            assert not any(x['pairs_gt_1e_minus_9'] for x in u['uv'])
            assert not any(u['topology'][a]for a in ('wrong_pair','repeated_triangles','collapsed_edges'))
            t=u['interfaces']
            assert t['body']==500 and not t['sections'] and not t['curved']
            assert not t['planes']['miss_or_over_1m']
            assert not any(v['outside']for q in u['footings']for v in q.values())
            for h in u['grade']['layers']:
                assert abs(h['min_z'])<.00005 and abs(h['max_z']-23.2)<.00005
            for s in ('1','2'):
                z=u['filters'][s]
                assert all(v['outside']==0 for v in z['sides'].values())
                assert all(v['outside']==0 for v in z['bases'].values())
                assert all(not v['centre']['bad'] and not v['clear']['bad'] and not v['gap']['bad'] for k,v in z['crown'].items() if k in ('front','inner'))
            old=out['before']
            for mode in u['views']:
                for field in ('visible','through_above_1mm','above_1mm'):
                    assert u['views'][mode][field]<old['views'][mode][field]
            assert u['alpha_ground']['02']['lost_contact_m2']<old['alpha_ground']['02']['lost_contact_m2']
            assert u['measurements']['mf_full_iou']>old['measurements']['mf_full_iou']
    return json.loads(json.dumps(out))
if __name__=='__main__':savej(P(sys.argv[3]),verify(*map(P,sys.argv[1:3])))
