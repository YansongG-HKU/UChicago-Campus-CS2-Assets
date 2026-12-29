"""Repeat the existing chapel stations and add the new base, porch and landing tests."""
from distance_proof import *
from rc_stone import K,shape
from rock_survey import run,xy
from actual_foot import alpha_grade
from rc_project import groups
import shapely as sh
from rc_cameras import interval
def targets(m):
    out={}
    def test(label,p,axis,s,target):
        d=np.eye(3)[axis]*s
        i,h,_=m.cast(p,np.broadcast_to(d,p.shape))
        ok=i>=0;err=abs(p[:,axis]+s*h-target)
        good=ok&(err<.00008)&(m.n[i,axis]*s<-.99)
        out[label]=dict(n=len(p),miss=int((~ok).sum()),off=int((~good).sum()),
           error_mean_mm=round(float(err[ok].mean()*1000.),6)if ok.any()else None,
           error_peak_mm=round(float(err[ok].max()*1000.),6)if ok.any()else None)
    for i,box in enumerate([(-12.11,-11.73,-36.80,-21.21),(-12.11,-11.73,-20.10,-6.72),
            (-12.11,-11.73,-5.6,7.81),(-12.11,-11.73,24.06,36.57),(-12.11,-10.93,37.73,40.17),
            (3.24,4.21,37.73,40.17),(3.82,4.21,26.49,36.57),(-8.04,.14,39.88,40.17),
            (-15.51,-14.74,9.69,10.105),(-15.51,-14.74,24.046,24.45)]):
        p=xy(*box,-.48,41,97)
        test('foot%d'%i,p,2,1.,0.)
        if i<8:
            p[:,2]=.875
            test('upper%d'%i,p,2,-1.,.7896696)
    for i,(x,y,Y,s)in enumerate([(-12.132983,-36.8,-21.2,1.),(-12.132983,24.05,36.58,1.),(4.225044,26.5,36.58,-1.)]):
        p=xy(y,Y,.02,.768,x-s*.44,171,38)
        test('face%d'%i,p[:,[2,0,1]],0,s,x)
    test('landing',xy(-8.40,.5,-40.178,-38.63,1.25,237,131),2,-1.,.82965)
    return out
def verify(d,e):
    result={'legacy':run(d,e)}
    side=result['legacy']['outside']
    assert not side['ray_back'] and not any(v['exact_back_hits']for v in side['views']),side['ray_back']
    for q in result['legacy']['after']:
        f=q['common_grade']
        assert f['n']>350000 and not any(f[n]for n in ('miss','off_target','wrong_orientation'))
        for k,v in q['sample_regions'].items():
            if k in ('north_posts','south_approach_from_sky'):continue
            assert not any(v[n]for n in ('miss','off_target','wrong_orientation')),(k,v)
        for v in q['sample_regions']['north_posts']:assert not v['miss']
    a=shape(readmesh(d,K,0))
    rr=groups(d)[0]
    assert len(readmesh(e,K,2).tri)==500
    assert np.max(abs(np.vstack(list(rr.values()))-readmesh(e,K,2).tri))<.00004
    for label,r in [('before',d),('after',e)]:
        record=result[label]=status(r,K)
        compact(label,K,record)
        record.update(alpha_ground=alpha_grade(r,K),floors=[])
        for l in range(3):
            m=readmesh(r,K,l);F=shape(m)
            marks=targets(m)
            tests=sum(row['n']for row in marks.values());bad=sum(row['off']for row in marks.values())
            f=dict(sole_m2=round(F.area,7),lost_m2=round((a-F).area,7),extra_m2=round((F-a).area,7),marks=marks,n=tests,off=bad)
            print(label,l,tests,bad,f['lost_m2'],f['extra_m2'],[(k,v['off'])for k,v in marks.items()if v['off']],flush=True)
            record['floors'].append(f)
        if label=='after':
            assert not record['clusters']and not any(q[0]for q in record['pairs'].values())
            assert not any(q['visible']for q in record['views'].values())
            assert f['lost_m2']<.001 and f['extra_m2']<.4
            assert all(z["off"]==0 and z["n"]==122127 for z in record["floors"])
            assert record["alpha_ground"]["02"]["lost_contact_m2"]==0.0
    result['matched_views']=interval(d,e,K)
    return json.loads(json.dumps(result))
if __name__=='__main__':savej(P(sys.argv[3]),verify(*map(P,sys.argv[1:3])))
