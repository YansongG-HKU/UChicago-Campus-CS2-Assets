"""Physical sections of the independent export, in the existing local frame.
No assertion about grade in Law Quadrangle or the game."""
from section_targets import *
from window_match import views
from emission_study import evaluate
K='Chicago/DAngeloLawLibrary'
def tests(m,l):
    x=np.linspace(-18.479,18.479,223)
    r=[]
    for a,b,z in [(22.345,22.63,.167),(22.02,22.311,.333),(21.15,21.98,.5)]:
        r.append(exact(m,grid(x,np.linspace(a,b,24),[2.43]),z))
    a=np.array([u+v+w for u in (-10.5,0.,10.5)for v in (-1.1,0,1.1) for w in [-.05,-.03,0,.03,.05]])
    stations=grid(a,[19.395],np.linspace(.535,3.121,119))
    # The near and middle frame sections are diamonds. Their centre ridges
    # coincide with the flat front of the simplified far frame.
    off=np.min(abs(stations[:,0,None]-np.array([u+v for u in (-10.5,0.,10.5)for v in (-1.1,0,1.1)])),axis=1)
    doors=exact(m,stations,19.18-(off if l<2 else 0),1,-1)
    cap=exact(m,grid(np.linspace(-20.76,20.76,151),np.linspace(-21.26,21.245,172),[27.]),21.30)
    feet=exact(m,grid(np.r_[np.linspace(-20.97,-18.56,53),np.linspace(18.56,20.97,53)],np.linspace(-9.965,-.035,172),[-1.]),0.,2,1)
    return dict(steps=r,door_uprights=doors,top=cap,side_footings=feet)
def study(prev,root):
    levels=[];layers=[];before=[];main=fbx(root,K,0,'_Win')[1]
    oldbody=fbx(prev,K,2)[1];oldwin=fbx(prev,K,2,'_Win')[1]
    vec=oldwin.tri-oldbody.tri[490:]
    error=float(np.max(abs(vec-.006*oldwin.n[:,None,:])))
    assert len(vec)==1399 and error<.000024
    for l in range(3):
        m,row=audit(prev,root,K,l)
        q=row['after'];w=fbx(root,K,l,'_Win')[1];f=q['fine_window']
        assert len(w.t)==1146 and np.array_equal(w.uv,main.uv) and abs(w.tri-main.tri).max()<.000012
        assert not q['exposed_plate_centers'] and not q['disconnected_groups_above_grade']
        assert not (f['missed_back'] or f['below_1mm'] or f['deep_20cm'])
        assert not q['topology']['wrong_pair']
        if l==2:assert len(m.t)==500
        row['measurements']=tests(m,l)
        row['same_facing_contact_m2']=round(float(inspect(m)[0]['pairwise_m2']),8)
        M=fbx(prev,K,l)[1];W=fbx(prev,K,l,'_Win')[1]
        row['previous_contact_m2']=round(float(inspect(M)[0]['pairwise_m2']),8)
        row['window_change']=views([(M,W),(m,w)],512)
        layers.append((m,w));before.append((M,W));levels.append(row)
        print(l,q['triangles'],row['window_change'],f['backing_distance_m_p0_p50_p100'],flush=True)
    return dict(levels=levels,previous_cards=1399,normal_offset_m=.006,maximum_corner_residual_m=round(error,9),
                previous_visibility=views(before,512),visible_windows=views(layers,512),
                emission=dict(before=evaluate(prev,K),after=evaluate(root,K)))
if __name__=='__main__':save(Path(sys.argv[3]),study(Path(sys.argv[1]),Path(sys.argv[2])))
