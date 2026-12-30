"""Verify the approach, studio roof, window cutouts and the independent grass mesh on actual Blender returns."""
from frozen_change import interval
from distance_proof import *
from actual_foot import alpha_grade
from cross_ledger import scan
from planeaudit import test
from logan_light import K,windows
from section_views import angular
from layer_sweep import texture_a
import shapely as sh
def grid3(x,y,z):
    return np.stack(np.broadcast_arrays(*np.ix_(x,y,z)),axis=-1).reshape(-1,3)
def routes(m,old=False):
    out={}
    def check(name,p,ax,sign,val,slope=False):
        n=sign*np.eye(3)[ax]
        i,h,_=m.cast(p,np.broadcast_to(n,p.shape))
        ok=i>=0
        err=abs(p[:,ax]+sign*h-val)
        on=ok&(err<.00009)&(m.n[i,ax]*sign<(-.63 if slope else -.999))
        out[name]=dict(samples=len(p),miss=int((~ok).sum()),bad=int((~on).sum()),
            max_mm_on_hits=round(float(err[ok].max())*1.e3,5)if ok.any()else None)
    for j,(level,y0,y1)in enumerate(((.84,43.715,44.815),(.56,44.815,45.365),(.28,45.365,45.915))):
        x=np.linspace(-7.96 if j==2 else -5.96,-.49,161)
        y=np.linspace(y0+.01,y1-.01,29)
        check('upper '+str(j),grid3(x,y,[1.13]),2,-1.,level)
        check('sole '+str(j),grid3(x,y,[-.31]),2,1.,0.)
        check('edge '+str(j),grid3(x,[y1+.02],np.linspace(level-.270,level-.01,19)),1,-1.,y1)
    x=np.linspace(-.46,16.51,229)
    y=np.linspace(44.73,45.80,31)
    check('strip',grid3(x,y,[1.11]),2,-1.,.96)
    check('strip base',grid3(x,y,[-.24]),2,1.,0.)
    check('strip edge',grid3(x,[45.89],np.linspace(.3,.95,27)),1,-1.,45.815)
    x=np.arange(-35.37,-8.,.5)
    line=np.arange(9)*10.-38.935
    base=10.61 if old else 10.6
    for j,v in enumerate((-3.4,1.29)):
        z=13.50-abs(v)*(13.50-base)/(6.8 if j==0 else 3.2)
        check('sawtooth '+str(j),grid3(x,line+v,[14.]),2,-1.,z,True)
    check('tower',grid3(np.linspace(3.,17.,97),np.linspace(18.,41.,147),[53.]),2,-1.,51.816)
    return out
def ground(m):
    T=m.tri
    at=abs(T[:,:,2]).max(1)<.00006
    down,up=[sh.union_all(sh.polygons(T[(m.n[:,2]*s>.99)&at,:,:2].round(4)))for s in (-1,1)]
    return dict(area_m2=round(down.area,6),up_m2=round(up.area,6),unsupported_m2=round(up.difference(down).area,6))
def detail(d,l):
    m=readmesh(d,K,l);w=readmesh(d,K,l,'_Win');g=readmesh(d,K,l,'_Gra')
    v=loose(m)[1];rests=[]
    for ix in v:
        t=m.tri[ix];p=t[normal(t)[:,1]<-.9999]
        z=dict(bounds=rounded(np.array(bounds(t))))
        if len(p):
            a=grid3(np.linspace(*[q[0]for q in bounds(p)],17),[p[0,0,1]],np.linspace(.952,1.549,41))
            f,h,_=w.cast(a,np.broadcast_to([0.,-1.,0.],a.shape))
            if (f>=0).all():z['light_gap_mm']=np.round([h.min()*1000.,h.max()*1000.],5).tolist()
        rests.append(z)
    a=(np.array([[.14,.28,.58],[.33,.33,.34],[.8,.09,.11],[.12,.71,.17]])@g.tri).reshape(-1,3)
    f,h,_=m.cast(a,np.broadcast_to([0.,0.,-1.],a.shape))
    return dict(support=rests,sole=ground(m),
        grass=dict(triangles=len(g.t),samples=len(h),miss=int((f<0).sum()),gap_mm=np.round(1000.*np.percentile(h,[0,50,100]),5).tolist()))

def invisible(d,e,l):
    from logan_light import transform
    m=readmesh(e,K,l)
    w=windows(d,K,l);cfg=[]
    for i in ([26,28,30]if l<2 else [24,40,42]):
        t=w.tri[w.group(i)];n=normal(t)[0]
        hidden=t if i==(24 if l==2 else 26)else transform(w,i,0,-5.975,-1)[0]
        cfg.append(angular(m,hidden,n,texture_a(e,K,l),density=23,num=41))
    return cfg
def incidence(m):
    # Vertex ids can be permuted when the distant version has a different wall depth.
    _,first,inv=np.unique(m.t.ravel(),return_index=True,return_inverse=True)
    return first[inv].reshape(m.t.shape)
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
                      triangles=len(m.t),steps=routes(m,label=='before'),junctions=detail(r,l),isolated=[dict(index=int(ix[0]),bounds=rounded(np.asarray(bounds(m.tri[ix]))))for ix in free])
            if l==2:item.update(views=a['views'],pairs=a['pairs'])
            else:item.update(views={str(k*len(el)):rows(r,K,l,N,k,el)[1]for N,k,el in [
                    (448,12,(1.,8.,28.,55.,84.)),(634,19,(.35,2.,9.,18.,37.,67.,84.))]},
                    pairs={z:[x['count'],round(float(x['pairwise_m2']),8)]for z,x in test(m).items()})
            a['floors'].append(item)
            print(l,label,item['loose'],item['pairs'],sum(q['bad']for q in item['steps'].values()),
                [(k,t['visible'],t['through_above_1mm'])for k,t in item['views'].items()],flush=True)
            if label=='after':
                assert len(free)==[2,2,0][l]
                join=item['junctions']
                assert abs(join['sole']['area_m2']-5041.01)<.0001 and join['sole']['unsupported_m2']==0.
                assert not join['grass']['miss'] and np.max(abs(np.array(join['grass']['gap_mm'])-15.))<.08
                assert all(.65<lo['light_gap_mm'][0]<=lo['light_gap_mm'][1]<.75 for lo in join['support'])
                item['occlusion']=invisible(d,e,l)
                assert not sum(x['escaped']for x in item['occlusion']),item['occlusion']
                W=readmesh(r,K,l,'_Win');base=readmesh(r,K,0,'_Win')
                assert len(W.t)==34 and np.array_equal(W.uv,base.uv)and np.array_equal(incidence(W),incidence(base))
                expected=base.tri.copy()
                if l==2:expected[:22]+=.19*base.n[:22,None,:]
                assert np.max(np.abs(W.tri-expected))<.00005
                assert np.array_equal(readmesh(r,K,l,'_Gra').tri,readmesh(d,K,l,'_Gra').tri)
                assert not sum(q['bad']for q in item['steps'].values()),item['steps']
                assert not sum(v['visible']for v in item['views'].values()),item['views']
                info=item['interfaces']
                assert info['count']==34 and not info['hits'] and not info['curved'] and not info['rear_over_1m']
                assert not info['edges']['interior_over_1mm']
                assert not any(item['shell'][n]for n in ('collapsed_edges','repeated_triangles','wrong_pair'))
                if l<2:
                    assert item['pairs']['opposed'][1]<4.46 and item['pairs']['same'][1]<.28
                else:
                    assert not any(item['shell'].values())
                    assert item['triangles']+info['count']+join['grass']['triangles']<=500
        if label=='after':
            assert not any(v['pairs_gt_1e_minus_9']for v in a['uv'])
            assert not any(v[0]for v in a['pairs'].values())
            assert a['interfaces']['body']==436
            for x in ['01','12','02']:
                for t in ['lost_contact_m2','new_contact_m2']:
                    assert a['alpha_ground'][x][t]<.0001
    result["matched_views"]=interval(d,e,K)
    return json.loads(json.dumps(result))
if __name__=='__main__':savej(P(sys.argv[3]),verify(*map(P,sys.argv[1:3])))
