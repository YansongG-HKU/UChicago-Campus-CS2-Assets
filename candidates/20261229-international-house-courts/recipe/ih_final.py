"""Inspect the towers, backing plates, courtyard voids and buttress contact in the real exported meshes."""
from frozen_change import interval
from distance_proof import *
from actual_foot import alpha_grade
from cross_ledger import scan
from planeaudit import test
from ih_tallglass import K,windows,regular,blocked
from section_views import angular
from layer_sweep import texture_a
import shapely as sh
from ih_elev import elevations
def grid3(x,y,z):
    return np.stack(np.broadcast_arrays(*np.ix_(x,y,z)),axis=-1).reshape(-1,3)
def stations(m,l):
    out={}
    def probe(name,p,ax,sign,val):
        dr=sign*np.eye(3)[ax]
        i,h,_=m.cast(p,np.broadcast_to(dr,p.shape))
        ok=i>=0
        err=abs(p[:,ax]+sign*h-val)
        on=ok&(err<.00009)&(m.n[i,ax]*sign<-.999)
        out[name]=dict(samples=len(p),miss=int((~ok).sum()),bad=int((~on).sum()),
            max_mm_on_hits=round(float(err[ok].max()*1000.),5)if ok.any()else None)
    for v,(lo,hi)in enumerate(((-18.8,-11.2),(1.45,18.7))):
        p=grid3(np.linspace(lo,hi,113),np.linspace(-11.1,8.12,151),[47.])
        i,h,_=m.cast(p,np.broadcast_to([0.,0.,-1.],p.shape))
        out['court%d'%v]=dict(samples=len(p),bad=int((i>=0).sum()))
    for v,(x,y,s)in enumerate(((-9.95,22.5,1),(-.05,22.5,1),(-19.,-22.5,-1),(19.,-22.5,-1))):
        X=np.linspace(x-.39,x+.39,35)
        probe('seat%d'%v,grid3(X,y-np.linspace(.006,.988,47)*s,[-.22]),2,1.,0.)
        probe('face%d'%v,grid3(X,[y+s*.17],np.linspace(.035,3.97,73)),1,-s,y)
    for v,(x,X)in enumerate(((-10.35,-10.),(0.,.35))):
        probe('return%d'%v,grid3(np.linspace(x+.005,X-.005,37),np.linspace(8.505,9.495,67),[-.12]),2,1.,0.)
    for v,x in enumerate((-10.,0.)):
        for u,y in enumerate((10.,21.)):
            probe('tower%d%d'%(v,u),grid3(np.linspace(x-.35,x+.35,41),np.linspace(y-.35,y+.35,43),[44.]),2,-1.,43.40)
    # Sample the formerly exposed gap exactly between wall and coping.
    if l<2:
        for ax,x,sign,a,b in [(0,-10.5,1,9.5,21.5),(0,.5,-1,9.5,21.5),(1,9.5,1,-10.5,.5),(1,21.5,-1,-10.5,.5)]:
            bones=[None,None];bones[ax]=x+sign*np.linspace(.0006,.0094,13);bones[1-ax]=np.linspace(a+.002,b-.002,379)
            strip=grid3(*bones,[41.630])
            # Intersecting corners are inside solid coping. Sample them at the upper surface.
            if ax==0:
                y=strip[:,1]
                member=((y>9.51)&(y<9.93))|((y>21.07)&(y<21.49))
                ends=strip[member].copy();ends[:,2]=42.494
                probe('solid end %.1f'%x,ends,2,-1.,42.445)
                strip=strip[~member]
            probe('coping %.1f'%x,strip,2,-1.,41.6)
    for x in (-10.56,0.):
        for y in (10.,20.99):
            probe('corner cap %.2f %.2f'%(x,y),grid3(np.linspace(x+.002,x+.558,53),np.linspace(y+.0005,y+.0095,17),[42.467]),2,-1.,42.445)
    return out
def ground(m):
    T=m.tri
    at=abs(T[:,:,2]).max(1)<.00006
    down,up=[sh.union_all(sh.polygons(T[(m.n[:,2]*s>.99)&at,:,:2].round(4)))for s in (-1,1)]
    mask=sh.box(-32,-21.5,32,21.5)-sh.box(-20,-12.5,-10,9.5)-sh.box(0,-12.5,20,9.5)
    for x,y in [(-9.95,22.),(-.05,22.),(-19.,-22.),(19.,-22.),(-9.95,9.),(-.05,9.)]:
        mask=mask|sh.box(x-.40,y-.5,x+.40,y+.5)
    return dict(area_m2=round(down.area,6),up_m2=round(up.area,6),unsupported_m2=round(up.difference(down).area,6),
                reference_m2=round(mask.area,6),missing_m2=round((mask-down).area,7),extra_m2=round((down-mask).area,7))
def incidence(m):
    _,first,inv=np.unique(m.t.ravel(),return_index=True,return_inverse=True)
    return first[inv].reshape(m.t.shape)
def verify(d,e):
    result={}
    t,q,f,ix,info=regular(d)
    for label,r in [('before',d),('after',e)]:
        a=result[label]=status(r,K)
        compact(label,K,a)
        a['grade']=grade(r,K);a['alpha_ground']=alpha_grade(r,K)
        a['floors']=[]
        for l in range(3):
            m=readmesh(r,K,l);free=loose(m)[1]
            item=dict(interfaces=scan(r,K,l),loose=len(free),shell=topology(m.p,m.t,.00005),
                triangles=len(m.t),tests=stations(m,l),sole=ground(m))
            if l==2:item.update(views=a['views'],pairs=a['pairs'])
            else:item.update(views={str(k*len(el)):rows(r,K,l,N,k,el)[1]for N,k,el in [
                (448,12,(1.,8.,28.,55.,84.)),(634,19,(.35,2.,9.,18.,37.,67.,84.))]},
                pairs={z:[x['count'],round(float(x['pairwise_m2']),8)]for z,x in test(m).items()})
            if l:
                near=readmesh(r,K,0)
                item['profiles']={'first_visible':elevations(near,m),'shaft_only':elevations(near,m,8.39)}
            a['floors'].append(item)
            print(l,label,item['loose'],item['pairs'],sum(q['bad']for q in item['tests'].values()),
                [(k,u['visible'],u['through_above_1mm'])for k,u in item['views'].items()],item['shell'],flush=True)
            if label=='after':
                assert not free
                assert item['sole']['missing_m2']==item['sole']['extra_m2']==0. and item['sole']['unsupported_m2']==0.
                W=readmesh(r,K,l,'_Win');base=readmesh(r,K,0,'_Win')
                assert len(W.t)==1468 and np.array_equal(W.uv,base.uv)and np.array_equal(incidence(W),incidence(base))
                assert np.max(np.abs(W.tri-(f if l==2 else t)))<.00005
                assert np.max(abs(q-W.uv))<.000001
                assert not sum(y['bad']for y in item['tests'].values()),item['tests']
                assert not sum(v['visible']for v in item['views'].values()),item['views']
                panel=item['interfaces']
                assert not panel['hits']and not panel['curved']and not panel['rear_over_1m']and not panel['front_under_9mm'],panel
                assert not panel['edges']['interior_over_1mm']
                assert not any(item['shell'][k]for k in ('collapsed_edges','repeated_triangles','wrong_pair'))
                if l<2:
                    item['occlusion']=blocked2(d,r,l,info)
                    assert not sum(x['escaped']for x in item['occlusion'].values()),item['occlusion']
                else:assert not any(item['shell'].values())
        if label=='after':
            assert not any(v['pairs_gt_1e_minus_9']for v in a['uv'])
            assert not any(v[0]for v in a['pairs'].values())
            assert a['interfaces']['body']<=500
            for x in ['01','12','02']:
                for key in ['lost_contact_m2','new_contact_m2']:
                    assert a['alpha_ground'][x][key]<.0001,(x,a['alpha_ground'][x])
    result["matched_views"]=interval(d,e,K)
    return json.loads(json.dumps(result))
def blocked2(d,r,l,info):
    from ih_tallglass import cuts,blind
    w=windows(d,K,l);m=readmesh(r,K,l);alpha=texture_a(r,K,l)
    out={}
    for i in cuts+blind:
        t=w.tri[w.group(i)];n=normal(t)[0]
        hide=t if i in blind else np.array(info[i]['removed'])
        item=angular(m,hide,n,alpha,density=21,num=41)
        item['area_m2']=round(float(np.linalg.norm(np.cross(hide[:,1]-hide[:,0],hide[:,2]-hide[:,0]),axis=1).sum()/2),7)
        out[i]=item
    return out
if __name__=='__main__':savej(P(sys.argv[3]),verify(*map(P,sys.argv[1:3])))
