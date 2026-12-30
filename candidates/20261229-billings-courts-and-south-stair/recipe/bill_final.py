"""Independent measurements on both sides of the actual interchange, including the wood / glass junction."""
from bill_interval import interval
from bill_material import panels
from distance_proof import *
from actual_foot import alpha_grade
from bill_windows import K
from cross_ledger import scan
def grid3(x,y,z):
    return np.stack(np.broadcast_arrays(*np.ix_(x,y,z)),axis=-1).reshape(-1,3)
def routes(m):
    out={}
    def check(name,p,ax,sign,val):
        n=sign*np.eye(3)[ax]
        i,h,_=m.cast(p,np.broadcast_to(n,p.shape))
        ok=i>=0
        err=abs(p[:,ax]+sign*h-val)
        on=ok&(err<.00006)&(m.n[i,ax]*sign<-.999)
        out[name]=dict(samples=len(p),miss=int((~ok).sum()),bad=int((~on).sum()),
            max_mm_on_hits=round(float(err[ok].max())*1.e3,5)if ok.any()else None)
    # The unobstructed tread is between the two posts. Test the full underside separately.
    y=[-18.62,-18.26,-17.90,-17.33]
    z=[0.,.16,.42,.68]
    for i in range(3):
        x=np.linspace(-2.19,2.19,141)
        band=np.linspace(y[i]+.015,y[i+1]-.015,37)
        check('tread '+str(i),grid3(x,band,[1.15]),2,-1.,z[i+1])
        check('riser '+str(i),grid3(x,[y[i]-.035],np.linspace(z[i]+.017,z[i+1]-.017,27)),1,1.,y[i])
        check('sole '+str(i),grid3(np.linspace(-2.58,2.58,153),band,[-.25]),2,1.,0.)
    for x in (-23.,23.):
        p=grid3(np.linspace(x-6.84,x+6.84,137),np.linspace(-22.84,-9.16,131),[43.])
        check('tower '+str(int(x)),p,2,-1.,42.)
    return out
def court(m):
    p=grid3(np.linspace(-15.42,15.42,189),np.linspace(-2.29,33.38,217),[43.])
    i,h,_=m.cast(p,np.broadcast_to([0.,0.,-1.],p.shape))
    return dict(vertical=len(p),blocked=int((i>=0).sum()))
def retained(d,e,l):
    old,w=[readmesh(r,K,l,'_Win')for r in (d,e)]
    g=group(w);ix=w.groups[20]
    changed=(np.amax(abs(old.tri-w.tri),axis=(1,2))>.00002)
    assert np.array_equal(np.flatnonzero(changed),ix)and len(ix)==2
    assert np.max(abs(w.tri[ix,:,1]+16.776))<.00004
    assert np.array_equal(w.uv,old.uv)and np.array_equal(w.t,old.t)
    assert abs((old.tri-w.tri)[:,:,[0,2]]).max()<.000026
    return dict(moved=ix.tolist(),indices_identical=True,uv_identical=True,faces=len(g),from_y_m=round(float(old.tri[ix,:,1].mean()),5),
                to_y_m=round(float(w.tri[ix,:,1].mean()),5))
def verify(d,e):
    result={}
    for label,r in [('before',d),('after',e)]:
        a=result[label]=status(r,K)
        compact(label,K,a)
        a['grade']=grade(r,K);a['alpha_ground']=alpha_grade(r,K)
        a['floors']=[]
        for l in range(3):
            m=readmesh(r,K,l)
            free=loose(m)[1]
            item=dict(interfaces=scan(r,K,l),loose=len(free),shell=topology(m.p,m.t,.00005),
                      triangles=len(m.t),panels=panels(r,l),steps=routes(m),court=court(m))
            if l==2:item.update(views=a['views'])
            else:item.update(views={str(k*len(el)):rows(r,K,l,N,k,el)[1]for N,k,el in [
                    (448,12,(1.,8.,28.,55.,84.)),(634,19,(.35,2.,9.,18.,37.,67.,84.))]})
            a['floors'].append(item)
            print(l,label,item['loose'],item['court'],sum(q['bad']for q in item['steps'].values()),
                [(k,t['visible'],t['through_above_1mm'])for k,t in item['views'].items()],flush=True)
            if label=='after':
                item['windows']=retained(d,e,l)
                assert min(p["dark"]for p in item["panels"]["openings"])>175
                assert item["panels"]["band"]["dark"]<185
                assert not free and not item['court']['blocked']
                assert not sum(q['bad']for q in item['steps'].values()),item['steps']
                assert not sum(v['visible']for v in item['views'].values()),item['views']
                info=item['interfaces']
                assert info['count']==5186 and info['panels']==689 and not info['hits'] and not info['curved'] and not info['rear_over_1m']
                assert not info['edges']['interior_over_1mm'] and not info['rear_under_03mm']
                assert not any(item['shell'][n]for n in ('collapsed_edges','repeated_triangles'))
        if label=='after':
            assert not any(v['pairs_gt_1e_minus_9']for v in a['uv'])
            assert not any(v[0]for v in a['pairs'].values())and not any(a['topology'].values())
            assert a['interfaces']['body']==498
            for x in ['01','12','02']:
                for t in ['lost_contact_m2','new_contact_m2']:
                    assert a['alpha_ground'][x][t]<.0001
    result["matched_views"]=interval(d,e)
    return json.loads(json.dumps(result))
if __name__=='__main__':savej(P(sys.argv[3]),verify(*map(P,sys.argv[1:3])))
