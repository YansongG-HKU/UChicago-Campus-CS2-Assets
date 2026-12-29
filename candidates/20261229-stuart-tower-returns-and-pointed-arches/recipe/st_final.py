"""Check apertures and retained geometry on the actual re-imported files."""
from st_shell import parts as generated
from st_cut import K,raw,local_group,area,clip,spans,crown
from distance_proof import *
from actual_foot import alpha_grade
from plane_clip import to_mesh
from reg_witness import windows,vertical,shoot,xy
from reg_pixel import face_check
from cross_ledger import scan
from exact_grade import shape
from section_views import angular,Wgrid
from st_cameras import interval
from st_reveal import perimeter
import shapely as sh
def apertures(ref,d):
    base=raw(ref,0);w=raw(ref,0,'_Win');model=raw(d,1)
    N=readmesh(ref,K,0);M=readmesh(d,K,1)
    s=Wgrid(11);records=[]
    for i,v in sorted(w.groups.items()):
        if len(v)!=25:continue
        arms=local_group(base,w,i)[0];faces=local_group(model,w,i)[0]
        t=N.tri[arms]
        assert len(arms)==48 and len(faces)in (20,48)
        target=to_mesh(M.tri[faces])
        p=(s@t).reshape(-1,3);n=np.repeat(N.n[arms],len(s),0)
        j,h,_=target.cast(p+n*.14,-n)
        error=abs(h[j>=0]-.14)
        records.append(dict(panel=i,triangles=len(faces),n=len(h),miss=int((j<0).sum()),
            mm=np.round(np.percentile(error,[0,50,95,100])*1000,6).tolist()))
    assert len(records)==20
    return records
def occupied(ref,d,l):
    w=raw(ref,l,'_Win')
    body=readmesh(d,K,l)
    records=[]
    for i,f in spans(w):
        g=w.groups[i];t=w.tri[g]
        if f(t.reshape(-1,3)).min()>=0:continue
        _,_,trim,_=clip(t,w.q[g],f)
        r=angular(body,trim,normal(t)[0],density=12,num=19)
        assert not r['escaped'],r
        records.append(dict(panel=i,m2=round(float(area(trim)),7),test=r))
    return records
def sample_piers(m):
    out=[]
    for x,direction in [(11.405,1.),(-10.295,-1.)]:
        for i in range(1,9):
            y=-23.515+53.34*i/9
            p=xy(*sorted([x+.005*direction,x+.695*direction]),y-.326,y+.326,z=-.041,n=67,m=59)
            base=shoot(m,p,[0.,0.,1.])
            p[:,2]=30.
            h=shoot(m,p,[0.,0.,-1.],cut=(24.7,24.92))
            out.append(dict(x=x,y=y,base=base,roof=h))
    return out
def stairs(m):
    out=[]
    for i in range(5):
        x=-12.545+.32*i
        p=xy(x+.005,x+.310,1.036+i*.025,5.274-i*.025,z=1.65,n=43,m=277)
        h=.24+.22*i
        out.append(shoot(m,p,[0.,0.,-1.],cut=(h-.0001,h+.0001)))
    return out
def compare(d,l,p,A):
    m=readmesh(d,K,l);w=readmesh(d,K,l,'_Win');S=shape(m)
    base=shoot(m,p,[0.,0.,1.],.000035)
    r=scan(d,K,l);s=windows(m,w,19)
    if not np.isfinite(s['standoff_mm'][-1]):s['standoff_mm'][-1]=None
    v=rows(d,K,l,648,19,(.35,2.,9.,18.,37.,67.,84.))[1]
    planes=test(m)
    a={k:[q['count'],round(float(q['pairwise_m2']),8)]for k,q in planes.items()}
    print(str(d),l,'floor',base['n'],base['miss'],base['off_target'],base['wrong_orientation'],'stairs',[z['off_target']for z in stairs(m)],'cuts',len(r['hits']),'back',v['visible'],a,flush=True)
    rec=dict(ground=base,sole_m2=round(S.area,7),missing_m2=round((A-S).area,7),extra_m2=round((S-A).area,7),
        stair=stairs(m),piers=sample_piers(m),crossing=r,window=s,planes=a,back=v,mesh=topology(m.p,m.t,1.e-5),
        highest_m=float(m.p[:,2].max()))
    if l<2:
        a1=raw(d,l)
        z=a1.tri[:,:,2]
        ids=[k for k,v in a1.groups.items()if len(v)in (2,10)and abs(np.min(z[v])-26.)<.00005 and abs(np.max(z[v])-27.04)<.00005]
        r=perimeter(m,w)
        group(w);backed=[]
        for item in r['measurements']:
            if item['face_count']==13:
                vertices=w.tri[w.groups[item['index']]]
                n=w.n[item['index']];z=(Wgrid(23)@vertices).reshape(-1,3)
                f,h,_=m.cast(z,np.broadcast_to(-n,z.shape))
                backed.append(dict(group=item['index'],count=len(f),miss=int((f<0).sum()),
                    under_mm=item['under_mm'],perimeter_points=item['points'],min_max_mm=np.round(1000*np.array([h.min(),h.max()]),6).tolist()))
        rec.update(louvre_panels=len(ids),reveal=r,portal=backed)
    return rec
def verify(d,e):
    N,M,F,B=readmesh(d,K,0),readmesh(d,K,1),readmesh(d,K,2),readmesh(e,K,2)
    A=shape(N)
    pts=xy(-12.56,12.56,-30.52,30.52,z=-.10,n=721,m=1489)
    points=pts[sh.contains_xy(A.buffer(-.001),pts[:,0],pts[:,1])]
    assert len(points)>800000
    r={}
    for i,folder in enumerate((d,e)):
        t=r[('before','after')[i]]=status(folder,K)
        t['ground']=alpha_grade(folder,K)
        t['details']=[compare(folder,l,points,A)for l in range(3)]
        t['arches']=apertures(d,folder)
        print('arches',sum(q['miss']for q in t['arches']),max(q['mm'][-1]for q in t['arches']),flush=True)
        if i:
            t['hidden']=[occupied(d,e,l)for l in [0,1]]
            t['views240']=face_check(B,1009,24,(.1,1.,3.1,9.,16.,25.,35.,54.,76.,88.))
            print('back240',t['views240']['verified_back_hits'],flush=True)
            assert not t['views240']['verified_back_hits']
            assert max(q['mm'][-1] for q in t['arches'])<.01 and all(not q['miss']for q in t['arches'])
            for s in t['details'][:2]:
                assert s['louvre_panels']==32 and len(s['portal'])==2
                assert all(q['under_mm']==q['points']for q in s['reveal']['measurements'] if q['face_count']!=13)
                assert all(not q['miss']for q in s['portal'])
            assert t['interfaces']['body']<=500 and not t['clusters']
            assert not t['pairs']['same'][0] and t['pairs']['opposed'][1]<.00001
            for v in t['details']:
                assert v['missing_m2']+v['extra_m2']<.0001
                assert not v['crossing']['hits']and not v['crossing']['curved']
                assert not v['back']['visible'] and not v['ground']['miss'] and not v['ground']['off_target'] and not v['ground']['wrong_orientation']
                assert all(not x['base']['miss'] and not x['base']['off_target'] for x in v['piers'])
            assert np.max(abs(np.vstack(list(generated(d).values()))-B.tri))<.000035
    r['transition']=interval(d,e,K)
    r['roof']=[vertical([M,F,M,B],res)for res in (910,1520,2400)]
    return json.loads(json.dumps(r,allow_nan=False))
if __name__=='__main__':savej(P(sys.argv[3]),verify(*map(P,sys.argv[1:3])))
