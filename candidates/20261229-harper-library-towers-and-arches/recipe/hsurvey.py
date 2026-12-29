"""Matched ground, roof, windows and visibility on the six re-imported Harper FBX meshes."""
from rock_survey import xy,shoot,vertical
from rock_visibility import check
from base_footprint import *
from edge_class import classify
from visibility import Wgrid
from planeaudit import test
from support_scan import clusters
from surface import topology
def floor(m):
    t=m.tri
    plane=(m.n[:,2]<-.999)&(t[:,:,2].max(1)<.069)
    assert plane.any()
    return sh.union_all(sh.polygons(t[plane,:,:2]),grid_size=.00001)
def on_glass(m,w):
    xyz=(Wgrid(15)@w.tri).reshape(-1,3)
    n=np.repeat(w.n,len(xyz)//len(w.t),axis=0)
    f,h,b=m.cast(xyz,-n)
    face,dist,_=m.cast(xyz,n)
    ok=f>=0
    return dict(points=len(n),no_wall=int((~ok).sum()),more_than_25mm=int((ok&(h>.025)).sum()),less_than_2mm=int((ok&(h<.002)).sum()),
        min_max_mm=(np.array([h[ok].min(),h[ok].max()])*1000.).round(5).tolist(),back=int(((n[ok]*m.n[f[ok]]).sum(1)<.01).sum()),
        other_face_in_front_20mm=int((dist<.020).sum()),other_face_in_front_300mm=int((dist<.30).sum()),edges=classify(m,w))
def station(m,areas):
    down=[0.,0.,-1.]
    x=shoot(m,areas,[0.,0.,1.])
    roof=dict(central_ridge=shoot(m,xy(-19.,19.,-3.7,3.7,n=237,m=135),down,cut=(24.51,26.4)),
        south_step=shoot(m,xy(-19.,19.,-8.7,-5.1,n=197,m=67),down,cut=(24.32,24.52)),
        north_step=shoot(m,xy(-19.,19.,5.1,8.7,n=197,m=67),down,cut=(24.32,24.52)),
        west_roof=shoot(m,xy(-37.,-25.,-9.,9.),down,cut=(33.75,34.24)),
        east_roof=shoot(m,xy(25.,37.,-9.,9.),down,cut=(33.75,34.24)),
        porch_local=shoot(m,xy(-3.25,3.25,10.33,12.21,z=4.37),down,cut=(4.25,4.28)),
        porch=shoot(m,xy(-3.25,3.25,10.33,12.21,z=7.),down,cut=(4.24,4.65)))
    for sign in (-1.,1.):
        for side in (-1.,1.):
            for shift in [23.2512,39.1488]:
                u,v=sign*shift,side*11.5744
                name='corner_'+str(u)+'_'+str(v)
                roof[name]=shoot(m,xy(u-.24,u+.24,v-.24,v+.24,n=31,m=31),down,cut=(40.4,41.2)if sign<0 else (39.53,39.67))
    return dict(base_m2=round(floor(m).area,6),common=x,roofs=roof)
def run(before,after):
    assets=[[readmesh(p,A,l)for l in range(3)]for p in (before,after)]
    bases=[floor(m)for r in assets for m in r]
    shared=sh.intersection_all(np.array(bases)).buffer(-.001)
    z=xy(-41.,41.,-14.,14.,z=-.25,n=1601,m=613)
    where=z[sh.contains_xy(shared,z[:,0],z[:,1])]
    summary=dict(shared_m2=shared.area)
    for name,d,q in zip(('before','after'),(before,after),assets):
        table=summary[name]=[]
        for l,m in enumerate(q):
            w=readmesh(d,A,l,'_Win')
            r=station(m,where)
            r['panes']=on_glass(m,w)
            print(name,l,'base',r['base_m2'],r['common'],flush=True)
            print('glass',r['panes'],flush=True)
            for k,item in r['roofs'].items():
                if item['miss']or item['off_target']or item['wrong_orientation']:print('roof',k,item,flush=True)
            if name=='after':
                r['exact_visibility']=[check(m,680,18,(.5,6,18,36,60,88))]
                if l==2:r['exact_visibility'].append(check(m,991,24,(.3,1.9,9,16,25,41,54,78,89)))
                for v in r['exact_visibility']:print('exact',l,v['width'],v['hits'],v['reversed'],v['exact_back_hits'],flush=True)
                real=asset(d,A,l)
                r['faces']={}
                for domain,model in [('binary',soup(real.tri)),('native',m)]:
                    r['faces'][domain]=dict(disconnected=clusters(model.tri,(.001,))[0]['above'],
                        topology=topology(model.p,model.t,.00001),same=test(model)['same']['count'])
                print(l,'edges',r['faces'],flush=True)
            table.append(r)
    summary['envelope']=[vertical([assets[0][1],assets[0][2],assets[1][1],assets[1][2]],n)for n in [612,768,1024,1536,2048,3120]]
    for r in summary['envelope']:print(r,flush=True)
    return summary
