"""Repeat contact, glazing and local grading checks using the actual Blender exports."""
from seat_report import *
from layer_sweep import sweep
from assembly_scope import study
from isac_glass import crossing,I
from man_plate_fix import K
from glass_metrics import measure
from physical_exposure import reaffirm
def grade(a,b,p):
    floors=[]
    for m in [a,b]:
        i,h,_=m.cast(p,np.broadcast_to([0.,0.,1.],p.shape))
        ok=(i>=0)&(abs(h-1.)<=.000055)
        floors.append(ok)
    diff=int((floors[0]^floors[1]).sum())
    assert diff==0,diff
    return dict(count=len(p),at_z0=list(map(lambda h:int(sum(h)),floors)),changed_contact=diff,band_mm=.055)
def verify(d,e):
    result={}
    for k in [I,K]:
        rec=result[k]={}
        ref=readmesh(d,k,0);lo,hi=bounds(ref.tri)
        p=xy(lo[0]+.001,hi[0]-.001,lo[1]+.001,hi[1]-.001,z=-1.,n=587,m=389)
        for l in range(3):
            a,b=[readmesh(root,k,l)for root in (d,e)]
            before,after=[body(root,k,l)for root in (d,e)]
            r=rec[str(l)]=dict(before=before,after=after,grade=grade(a,b,p))
            r['supports']=[study(root,k,l)for root in (d,e)]
            assert r['supports'][1]['above']==(3 if k==I and l==0 else (2 if k==K and l==0 else 0))
            if k==K and l<2:
                assert after['sides']['backs']==before['sides']['backs']
            else:assert not after['sides']['backs']
            if k==I:
                w,v=[readmesh(r0,k,l,'_Win')for r0 in (d,e)]
                r['section_before']=crossing(a,w)
                r['section_after']=crossing(b,v)
                assert not r['section_after'] and not after['window']['edges']['interior_over_1mm']
                for typ in ('f2','f4'):
                    s=measure(v.uv.astype(typ).astype('f8'))
                    assert not any(s[name]for name in ['intersections','small','zero'])
                    r['window_uv_'+typ]=s
            elif l<2:
                g,h=[readmesh(root,k,l,'_Gls')for root in (d,e)]
                assert np.array_equal(g.tri,h.tri) and np.array_equal(g.uv,h.uv)
                r['glass_unchanged']=len(g.t)
                if l==0:
                    assert r['supports'][1]['kind']=={'glass':2}
                    r['below_one_square_mm']=[int((x.area<1.e-6).sum())for x in (a,b)]
                    assert r['below_one_square_mm']==[4,0]
            if l==2:
                r['exposure']=reaffirm(b,np.arange(len(b.t)))
                assert not r['exposure']['confirmed']
            r['assembly_views']=[sweep(root,k,l)['summary']for root in (d,e)]
            if k==K and l==1:assert r['assembly_views'][1]==r['assembly_views'][0]
            else:assert not r['assembly_views'][1]['visible']
            print(k,l,before['off_grade_islands'],after['off_grade_islands'],before['sides']['backs'],after['sides']['backs'],r['grade'],r['assembly_views'][1]['visible'],flush=True)
        for name,root in [('baseline',d),('candidate',e)]:
            rec[name]=row(evidence(root,k,N=512,top_N=1536,street=(1.,7.,23.),naz=12))
            print(k,name,*[rec[name]['mf_full_'+field]for field in ['roof','integral','iou']],flush=True)
    return json.loads(json.dumps(result))
if __name__=='__main__':savej(sys.argv[3],verify(*map(P,sys.argv[1:3])))
