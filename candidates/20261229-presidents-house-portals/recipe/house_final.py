"""Verify loaded FBX stairs and the unchanged affine window mapping. Use all layers for oblique screening."""
from distance_proof import *
from actual_foot import alpha_grade
from house_hull import K
from cross_ledger import scan
def point_grid(x,y,z):
    return np.stack(np.broadcast_arrays(*np.ix_(x,y,z)),axis=-1).reshape(-1,3)
def routes(m):
    out={}
    def check(name,p,axis,direction,val):
        n=direction*np.eye(3)[axis]
        i,h,_=m.cast(p,np.broadcast_to(n,p.shape))
        err=abs((p[:,axis]-val)+direction*h)
        ok=(i>=0)&(err<=.00005)&(direction*m.n[i,axis]<-.999)
        out[name]=dict(samples=len(p),miss=int((i<0).sum()),bad=int((~ok).sum()),max_mm=round(float(err[i>=0].max())*1.e3,6) if i.max()>=0 else None)
    for axis,tag,x,X,stations,upper,step in [(1,'south',2.9,5.5,[-17.2,-16.9,-16.6,-16.3,-15.5],-15.946,.18),
                    (0,'west',-4.8,-2.,[-9.,-8.7,-8.4,-7.6],-7.906,.16)]:
        def plane(t,z):
            s=np.linspace(x+.015,X-.015,117)
            return point_grid(s,t,z) if axis else point_grid(t,s,z)
        for j,(a,b)in enumerate(zip(stations,stations[1:])):
            sides=np.linspace(a+.008,b-.008,27)
            check(tag+' base '+str(j),plane(sides,[-.45]),2,1.,0.)
            check(tag+' top '+str(j),plane(np.linspace(a+.008,min(upper,b-.008),27),[1.43]),2,-1.,step*(j+1))
            check(tag+' riser '+str(j),plane([a-.033],np.linspace(step*j+.012,step*(j+1)-.012,21)),axis,1.,a)
    return out
def lights(d,e,l):
    a,w=[readmesh(r,K,l,'_Win')for r in (d,e)]
    assert len(a.tri)==86 and len(w.tri)==88
    p=Wgrid(17)
    x=(p@w.tri).reshape(-1,3)
    n=np.repeat(w.n,len(p),axis=0)
    f,h,bar=a.cast(x+n*.001,-n)
    assert np.min(f)>=0 and np.min((n*a.n[f]).sum(1))>.99999
    uv=abs(a.sample(f,bar)-(p@w.uv).reshape(-1,2)).max()
    delta=abs(h-.001).max()
    assert uv<.000003 and delta<.00003
    return dict(samples=len(x),max_uv_error=round(float(uv),9),max_distance_um=round(float(delta)*1.e6,6))
def verify(d,e):
    result={}
    for label,r in [('before',d),('after',e)]:
        a=result[label]=status(r,K)
        compact(label,K,a)
        a['grade']=grade(r,K)
        a['alpha_ground']=alpha_grade(r,K)
        a['floors']=[]
        for l in range(3):
            m=readmesh(r,K,l)
            parts=loose(m)[1]
            plane=test(m)
            item=dict(interfaces=scan(r,K,l),loose=len(parts),
                pairs={z:[s['count'],round(float(s['pairwise_m2']),9)]for z,s in plane.items()},
                shell=topology(m.p,m.t,.00005),steps=routes(m))
            if l==2:item.update(views=a['views'])
            else:
                item.update(views={str(k*len(el)):rows(r,K,l,N,k,el)[1]for N,k,el in [
                    (448,12,(1.,8.,28.,55.,84.)),(634,19,(.35,2.,9.,18.,37.,67.,84.))]})
            a['floors'].append(item)
            print(l,label,item['loose'],item['pairs'],sum(q['bad']for q in item['steps'].values()),
                [(k,t['visible'],t['through_above_1mm'])for k,t in item['views'].items()],flush=True)
            if label=='after':
                item['retained']=lights(d,e,l)
                assert not parts and not plane['opposed']['count'] and plane['same']['pairwise_m2']<.000003
                assert not sum(q['bad']for q in item['steps'].values())
                assert not sum(v['visible']for v in item['views'].values())
                info=item['interfaces']
                assert info['count']==88 and not info['hits'] and not info['curved'] and not info['rear_over_1m']
                assert not any(item['shell'][n]for n in ('wrong_pair','collapsed_edges','repeated_triangles'))
        if label=='after':
            b=result['before']
            assert not any(v['pairs_gt_1e_minus_9']for v in a['uv'])
            assert not any(v[0]for v in a['pairs'].values())
            assert a['interfaces']['body']==412
            assert a['alpha_ground']['02']['lost_contact_m2']<.0001
            assert a['measurements']['mf_full_iou']>b['measurements']['mf_full_iou']
    return json.loads(json.dumps(result))
if __name__=='__main__':savej(P(sys.argv[3]),verify(*map(P,sys.argv[1:3])))
