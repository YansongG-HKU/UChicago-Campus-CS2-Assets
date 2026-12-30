"""Measure the exposed steps, the landing underside and the four piers after actual Blender reimport."""
from frozen_change import interval
from distance_proof import *
from actual_foot import alpha_grade
from cross_ledger import scan
from planeaudit import test
K='Chicago/ISAC'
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
    # Start close to the landing to isolate the tread from doorway and joinery above.
    x=np.linspace(-27.535,-21.865,167)
    for i in range(4):
        y=32.65+i*.32
        z=.5-i*.10
        band=np.linspace(31.94 if i==0 else y-.315,y-.005,31)
        check('tread '+str(i),grid3(x,band,[z+.045]),2,-1.,z)
        check('riser '+str(i),grid3(x,[y+.015],np.linspace((z-.1 if i<3 else 0.)+.005,z-.005,17)),1,-1.,y)
        underside=np.linspace([31.605,32.075,32.395,32.715][i],[32.065,32.385,32.705,33.605][i],27)
        check('soffit '+str(i),grid3(x,underside,[-.21]),2,1.,z-.20)
    check('landing behind door',grid3(x,np.linspace(31.61,31.74,27),[.54]),2,-1.,.5)
    for j,c in enumerate((-15.1,-6.15,2.55,11.5)):
        u=np.linspace(c-.29,c+.29,41);v=np.linspace(-32.08,-31.61,31)
        check('pier front '+str(j),grid3(u,[-32.45],np.linspace(.01,12.19,181)),1,1.,-32.09)
        check('pier top '+str(j),grid3(u,v,[12.36]),2,-1.,12.2)
        check('pier sole '+str(j),grid3(u,v,[-.26]),2,1.,0.)
    return out
def screening(d,k):
    for l in range(3):
        m=readmesh(d,k,l);vals=routes(m)
        print(l,sum(v['samples']for v in vals.values()),sum(v['bad']for v in vals.values()),
              [(item,v['bad'],v['max_mm_on_hits'])for item,v in vals.items()if v['bad']])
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
                      triangles=len(m.t),steps=routes(m),isolated=[dict(index=int(ix[0]),bounds=rounded(np.asarray(bounds(m.tri[ix]))))for ix in free])
            if l==2:item.update(views=a['views'],pairs=a['pairs'])
            else:item.update(views={str(k*len(el)):rows(r,K,l,N,k,el)[1]for N,k,el in [
                    (448,12,(1.,8.,28.,55.,84.)),(634,19,(.35,2.,9.,18.,37.,67.,84.))]},
                    pairs={z:[x['count'],round(float(x['pairwise_m2']),8)]for z,x in test(m).items()})
            a['floors'].append(item)
            print(l,label,item['loose'],item['pairs'],sum(q['bad']for q in item['steps'].values()),
                [(k,t['visible'],t['through_above_1mm'])for k,t in item['views'].items()],flush=True)
            if label=='after':
                assert len(free)==[3,0,0][l]
                assert not sum(q['bad']for q in item['steps'].values()),item['steps']
                assert not sum(v['visible']for v in item['views'].values()),item['views']
                info=item['interfaces']
                assert info['count']==[243,243,812][l] and not info['hits'] and not info['curved'] and not info['rear_over_1m']
                assert not info['edges']['interior_over_1mm']
                assert not any(item['shell'][n]for n in ('collapsed_edges','repeated_triangles','wrong_pair'))
                assert not item['pairs']['opposed'][0] and item['pairs']['same'][1]<.0004
        if label=='after':
            assert not any(v['pairs_gt_1e_minus_9']for v in a['uv'])
            assert not any(v[0]for v in a['pairs'].values())
            assert a['interfaces']['body']==499
            for x in ['01','12','02']:
                for t in ['lost_contact_m2','new_contact_m2']:
                    assert a['alpha_ground'][x][t]<.0001
    result["matched_views"]=interval(d,e,K)
    return json.loads(json.dumps(result))
if __name__=='__main__':savej(P(sys.argv[3]),verify(*map(P,sys.argv[1:3])))
