from reg_fit import *
from reg_section import section
from rock_visibility import check
from rock_survey import xy,shoot,vertical
from visibility_street import exposure
from visibility import Wgrid
from reg_panes import panes
from precision import orient
def windows(m,w,n=43):
    samples=Wgrid(n)
    count=Counter()
    low=1.;high=0.;forward=1.
    for j in range(0,len(w.t),180):
        batch=w.tri[j:j+180]
        p=(samples@batch).reshape(-1,3)
        N=np.repeat(w.n[j:j+180],len(samples),0)
        f,h,_=m.cast(p,-N);v,u,_=m.cast(p,N)
        low=min(low,float(h.min()));high=max(high,float(h.max()));forward=min(forward,float(u.min()))
        count.update(dict(points=len(p),no_support=int((f<0).sum()),rear_bad=int(((m.n[f]*N).sum(1)<.01).sum()),
            near=int((h<.003).sum()),distant=int((h>.025).sum()),cooriented_front=int(((v>=0)&((N*m.n[v]).sum(1)>.01)).sum()),
            below_6mm=int((u<.006).sum()),below_7mm=int((u<.007).sum())))
    return dict(**count,standoff_mm=np.round(np.array([low,high])*1000.,6).tolist(),nearest_frame_mm=min(1000.,round(1000.*forward,6)),edges=classify(m,w))
def base(m):
    mask=(m.n[:,2]<-.999)&(m.tri[:,:,2].max(1)<.001)
    return sh.union_all(sh.polygons(m.tri[mask,:,:2]),grid_size=.0001)
def run(prev,new):
    assets=[[readmesh(d,R,l)for l in range(3)]for d in (prev,new)]
    soles=[base(m) for ms in assets for m in ms]
    common=sh.intersection_all(np.asarray(soles))
    z=xy(-52.,52.,-62.29,62.29,z=-.20,n=1109,m=1267)
    p=z[sh.contains_xy(common.buffer(-.001),z[:,0],z[:,1])]
    out=dict(common_footprint_m2=round(common.area,6))
    for name,d,ms in zip(('before','after'),(prev,new),assets):
        record=out[name]=[]
        for l,m in enumerate(ms):
            w=readmesh(d,R,l,'_Win')
            glass=readmesh(d,R,l,'_Gls')
            r=dict(base_area_m2=round(base(m).area,6),foot=shoot(m,p,[0.,0.,1.],cut=(-.000055,.000055)))
            print('begin',name,l,r['base_area_m2'],r['foot'],flush=True)
            r['sections']=section(m,glass,l,name=='after')
            r['windows']=g=windows(m,w,43 if name=='after'else 14)
            print('window',l,g,flush=True)
            r['pairs']={}
            for label,bod in [('binary',soup(asset(d,R,l).tri)),('native',m)]:
                issues=test(bod)
                r['pairs'][label]=dict(same=issues['same']['count'],opposed=issues['opposed']['count'],
                    topology=topology(bod.p,bod.t,.00001),loose=clusters(bod.tri,(.001,))[0]['above'])
                print(label,l,r['pairs'][label],flush=True)
            if name=='after':
                r['screen']=[check(m,612,16,(.2,2,10,21,42,66,89))]
                if l==2:r['screen'].append(check(m,1009,24,(.1,1.,3.1,9.,16.,25.,35.,54.,76.,88.)))
                for q in r['screen']:print(l,'pixel',q['hits'],q['reversed'],q['exact_back_hits'],flush=True)
            if l==2:
                g,h=exposure(m,np.arange(len(m.t)),n=6,num=24)
                r['far_back']=dict(hits=int(h.sum()),faces=np.flatnonzero(h).tolist())
                print(l,'exposure',r['far_back'],flush=True)
            record.append(r)
    out['envelope']=[vertical([assets[0][1],assets[0][2],assets[1][1],assets[1][2]],i)for i in [612,768,1024,1536,2048,3120]]
    for r in out['envelope']:print(r['resolution'],r['before']['high_return_m2'],r['after']['high_return_m2'],flush=True)
    return out
if __name__=='__main__':savej(P(sys.argv[3]),run(P(sys.argv[1]),P(sys.argv[2])))
