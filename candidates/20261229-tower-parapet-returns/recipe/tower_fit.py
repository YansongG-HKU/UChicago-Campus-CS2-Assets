"""Registered cutout test. Bilinear opacity and unit weights for all layers except the cutout body."""
from shared_origin import GROUPS,inspect
from tower_returns import SPECS
from geo import *
from masked_views import cast,texture_a,scale
from ortho import axes
from grade_witness import xy,shoot
from planeaudit import test
from edge_class import classify
def ledges(d,k):
    a=readmesh(d,k,2);m=readmesh(d,k,1)
    h,ids=SPECS[k]
    out=[]
    for num,idx in enumerate(ids):
        end=len(a.t)-2*(len(ids)-num)
        faces=a.tri[end:end+2]
        assert a.n[end:end+2,2].min()>.9999
        lo,hi=bounds(faces)
        short=int(np.argmin(hi[:2]-lo[:2]));long=1-short
        assert abs(hi[short]-lo[short]-.48)<.00004 and np.abs(faces[:,:,2]-h).max()<.00004
        # Inside the shared 0.42 m stone strip. At the outside edges the simplified return is flush.
        u=xy(.002,.998,.083,.917,z=h+.022,n=883,m=19)
        uv=u[:,:2].copy()
        u[:,long]=lo[long]+(hi[long]-lo[long])*uv[:,0]
        u[:,short]=lo[short]+(hi[short]-lo[short])*uv[:,1]
        wells=[]
        for obj in (m,a):
            ids0,z,B=obj.cast(u,np.broadcast_to([0.,0.,-1.],u.shape))
            on=(ids0>=0)&(abs(z-.022)<.00006)&(obj.n[ids0,2]>.9999)
            wells.append(dict(samples=len(u),flush=int(on.sum()),nearer=int((z<.02194).sum()),miss=int((ids0<0).sum()),different=int((~on).sum())))
        assert wells[1]['flush']>.9*len(u),wells
        out.append(dict(start=idx,nominal_m=h,middle=wells[0],far=wells[1]))
    return out
def bars(d,e,k):
    rows=[]
    for i,j,az in [(342,492,-90.),(422,494,90.)]:
        curves=[]
        for root,offset,count in [(d,i,4),(e,j,2)]:
            a=readmesh(root,k,2)
            sel=slice(offset,offset+count)
            curves.append((Mesh(a.p,a.t[sel],a.uv[sel]),texture_a(root,k,2)))
        lo,hi=bounds(curves[0][0].tri)
        assert np.max(abs(np.asarray(bounds(curves[1][0].tri))-[lo,hi]))<.00003
        samples=[]
        for da,el in [(0.,0.),(29.,3.),(-41.,13.),(53.,4.)]:
            N=682;f=axes(az+da,el)
            states=[]
            for mesh,img in curves:
                p=(mesh.p-(lo+hi)*.5)@f
                p[:,:2]=p[:,:2]*[437.,90.]+N*.5
                for level in [1,2,4]:
                    z,idx=cast(p,mesh,N,scale(img,level),cull=1)
                    states.append(idx>=0)
            q=dict(az_deg=az+da,elevation_deg=el,scales=[])
            for r in range(3):
                a,b=states[r],states[r+3]
                assert a.any()
                q['scales'].append(dict(pixel_box=2**r,input=int(a.sum()),output=int(b.sum()),lost=int((a&~b).sum()),extra=int((b&~a).sum()),iou=round(float((a&b).sum()/(a|b).sum()),6)))
            assert all(measure['iou']==1. for measure in q['scales']),q
            samples.append(q)
        rows.append(dict(first=i,after=j,samples=samples))
    return rows
def verify(d,e,keys=None):
    records={}
    for name in GROUPS['Tower']:
        k=key(name)
        x={}
        for l in range(3):
            a,b=[readmesh(root,k,l)for root in [d,e]]
            w,v=[readmesh(root,k,l,'_Win')for root in [d,e]]
            assert np.array_equal(w.tri,v.tri) and np.array_equal(w.uv,v.uv)
            same=bool(np.array_equal(a.tri,b.tri) and np.array_equal(a.uv,b.uv))
            if l!=2 or k not in SPECS:assert same
            # Compare the actual first hit from below. A pitched roof over an opening is not a floating foundation.
            lo,hi=bounds(a.tri)
            q=xy(lo[0],hi[0],lo[1],hi[1],z=-1.,n=457,m=397)
            g=[shoot(u,q,np.array([0.,0.,1.]),limit=.001)for u in [a,b]]
            x[str(l)]=dict(before=len(a.t),after=len(b.t),before_bounds_m=rounded(bounds(a.tri)),
                  after_bounds_m=rounded(bounds(b.tri)),same_triangles_and_uv=same,unchanged_window_triangles=len(v.t),underside=g)
            if l==2:
                x['2']['clearance']=[dict(planes=test(z)['same']['count'],interior=classify(z,w)['interior_over_1mm'])for z in [a,b]]
                if k in SPECS:x['2']['ledges']=ledges(e,k)
                if name=='MandelHall':x['2']['grille']=bars(d,e,k)
        records[k]=x
        print(k,x['2']['after'],x['2']['clearance'],flush=True)
    for name,root in [('prior',d),('current',e)]:
        r=records[name]=inspect(root,GROUPS['Tower'])
        assert all(not v['back']for v in r['summary'][:2])
        print(name,r['summary'][2]['back'],r['summary'][2]['through'],r['views'][-2]['mf']['visible']['over_1m_m2'],flush=True)
    assert all(records['current']['summary'][2][v]<records['prior']['summary'][2][v]for v in ['back','over1m','through'])
    return records
if __name__=='__main__':savej(sys.argv[3],verify(*map(P,sys.argv[1:3])))
