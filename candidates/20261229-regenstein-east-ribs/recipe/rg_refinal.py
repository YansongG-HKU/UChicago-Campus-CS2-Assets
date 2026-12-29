"""Re-test actual roofs, stairs, panes, street depth and returns on both native imports."""
from distance_proof import *
from actual_foot import alpha_grade
from rg_flutes import K,shape,generate
from reg_witness import windows,vertical,shoot,xy
from reg_section import section,rises
from reg_pixel import face_check
from cross_ledger import scan
import shapely as sh
from regen_cameras import interval
def planes(d,p,sole):
    out=[]
    for l in range(3):
        m=readmesh(d,K,l);w=readmesh(d,K,l,'_Win')
        g=readmesh(d,K,l,'_Gls')
        F=shape(m)
        a=shoot(m,p,[0.,0.,1.])
        assert not(a['miss']or a['off_target']or a['wrong_orientation']),a
        r=rises(m,l)
        assert all(not q['miss']and not q['reverse']and max(map(abs,q['min_max_mm']))<(.003 if l==2 else .52) for q in r),r
        h=windows(m,w)
        assert not any(h[q]for q in ('no_support','rear_bad','near','distant','cooriented_front','below_7mm')),h
        assert not any(h['edges'][q]for q in ('probe_edges','return_edges','interior','deep'))
        assert not loose(m)[1]
        item=dict(stations=section(m,g,l,True),deck_returns=r,panes=h,grade=a,
              area_m2=round(F.area,7),missing_m2=round((sole-F).area,7),extra_m2=round((F-sole).area,7),
              threshold_m=.00005,shell=topology(m.p,m.t,.00005),cuts=scan(d,K,l))
        if l==2:
            item['sides']=face_check(m,1009,24,(.1,1.,3.1,9.,16.,25.,35.,54.,76.,88.))
            assert not item['sides']['verified_back_hits']
        out.append(item)
        print(l,h['points'],a['n'],item['missing_m2'],item['extra_m2'],flush=True)
    return out
def stats(a,t):
    k=np.isfinite(a)&np.isfinite(t);v=abs(t[k]-a[k])
    return dict(samples=int(k.size),both=int(k.sum()),one_miss=int(np.sum(np.isfinite(a)^np.isfinite(t))),
        above_1m=int(sum(v>1.)),above_2m=int(sum(v>2.)),above_5m=int(sum(v>5.)),
        mean_m=round(float(v.mean()),7),rms_m=round(float((v@v/len(v))**.5),7),
        p95_m=round(float(np.percentile(v,95)),7),max_m=round(float(v.max()),7))
def profiles(m,f,b):
    out=[]
    def profile(label,ax,s,lo,hi,z,step=.01831,zstep=.27531):
        X,Z=np.meshgrid(np.arange(lo+.004,hi,step),np.arange(.013,z,zstep))
        p=np.c_[X.ravel()*0.-70.*s,X.ravel(),Z.ravel()]
        if ax==1:p=p[:,[1,0,2]]
        n=np.broadcast_to(np.eye(3)[ax]*s,p.shape)
        def cast(m):
            i,h,_=m.cast(p,n)
            return np.where(i>=0,h,np.inf)
        a,x,y=map(cast,(m,f,b))
        row=dict(name=label,axis=ax,sign=s,domain=[lo,hi,z],before=stats(a,x),after=stats(a,y))
        print(label,row['before']['mean_m'],row['after']['mean_m'],row['after']['max_m'],flush=True)
        out.append(row)
    for label,ax,s,lo,hi in [('south',1,1.,-53.,53.),('west',0,1.,-63.,63.),('north',1,-1.,-53.,53.),('east',0,-1.,-63.,63.)]:
        profile(label,ax,s,lo,hi,31.)
    for label,lo,hi in [('jog',-33.,-31.),('lintel',28.,29.),('return',29.,42.),('corner',41.45,43.40)]:
        profile(label,1,1.,lo,hi,30.,.004,.1343)
    return out
def verify(d,e):
    result={}
    N=readmesh(d,K,0);M=readmesh(d,K,1);F=readmesh(d,K,2);B=readmesh(e,K,2)
    A=shape(N)
    assert (A^shape(M)).area<.0001
    common=sh.intersection_all(np.asarray([A,shape(F),shape(B)]))
    z=xy(-52.,52.,-62.29,62.29,z=-.20,n=1109,m=1267)
    p=z[sh.contains_xy(common.buffer(-.001),z[:,0],z[:,1])]
    assert len(p)>1020000
    result['streets']=profiles(M,F,B)
    result['roof']=[vertical([M,F,M,B],i) for i in (612,768,1024,1536,2048,3120)]
    for l,r in enumerate((d,e)):
        a=result[('before','after')[l]]=status(r,K)
        compact(l,K,a)
        a['alpha_ground']=alpha_grade(r,K)
        a['floors']=planes(r,p,A)
        assert not a['clusters'] and all(not v[0]for v in a['pairs'].values())
        assert all(not v['visible']for v in a['views'].values())
        for tag in ('','_Win','_Gls'):
            for ll in range(3):
                m,n=[readmesh(x,K,ll,tag)for x in (d,e)]
                if ll!=2 or tag=='_Gls':
                    for key in ('p','t','uv'):assert np.array_equal(getattr(m,key),getattr(n,key))
        w=readmesh(r,K,2,'_Win');u=readmesh(r,K,1,'_Win')
        assert len(w.t)==2348 and np.array_equal(w.uv,u.uv)
        a['window_vertex_distance_mm']=np.round(1000*np.percentile(np.linalg.norm(w.tri-u.tri,axis=2),[0.,50,95,99,100]),5).tolist()
        if l:
            parts,v=generate(d)
            t=np.vstack(list(parts.values()))
            assert np.max(np.abs(B.tri-t))<.00005 and np.max(np.abs(w.tri-v))<.00005
            assert a['interfaces']['body']==499 and a['interfaces']['sections']==0
            assert a['floors'][2]['missing_m2']+a['floors'][2]['extra_m2']<204
    s=result['streets']
    assert s[0]['after']['mean_m']<s[0]['before']['mean_m']
    assert s[-1]['after']['max_m']<1.10 and s[-1]['before']['max_m']<1.10
    assert not s[-1]['before']['above_2m'] and not s[-1]['after']['above_2m']
    assert s[-1]['after']['one_miss']==s[-1]['before']['one_miss']==487
    assert result['after']['window_vertex_distance_mm'][2]<563. and result['after']['window_vertex_distance_mm'][4]<780.
    result['matched_views']=interval(d,e,K)
    return json.loads(json.dumps(result))
if __name__=='__main__':savej(P(sys.argv[3]),verify(*map(P,sys.argv[1:3])))
