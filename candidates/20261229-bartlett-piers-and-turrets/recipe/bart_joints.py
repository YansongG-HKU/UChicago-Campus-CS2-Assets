"""Derive a single parallax chart from the loaded distance tier. Demand full occlusion on every tier."""
from plane_clip import *
from section_views import angular
from layer_sweep import texture_a
from bart_control import K
def plan(d,ixlist=None,quality=1):
    m=[limits(readmesh(d,K,l)) for l in range(3)]
    a=[texture_a(d,K,l) for l in range(3)]
    ref=readmesh(d,K,2,'_Win');group(ref)
    G=windows(d,K,2)
    plan=[]
    cuts=crossings(m[2],ref)[0];print('sections',cuts,flush=True)
    for i in (ixlist if ixlist is not None else sorted(cuts)):
        ix=ref.groups[i];w=G.tri[ix];q=G.q[ix];n=ref.n[i]
        face,new,lost,data=project(m[2],w,q,n,limit=40.,grid=.00001)
        assert len(face)>0 and len(lost)>0
        checks=[]
        for j,shell in enumerate(m):
            match=validate(shell,w,lost,n,limit=40.)
            seen=angular(shell,lost,n,a[j],density=12 if quality else 5,num=36 if quality else 12)
            checks.append(dict(normal=match,angular=seen))
        report=[r['angular']['escaped'] for r in checks]
        ok=all(r['normal']['valid']for r in checks)and not sum(report)
        print(i,len(face),data['trim'],report,ok,sign_ok(new),unsafe(new),flush=True)
        if ok and sign_ok(new)and not unsafe(new).any():
            plan.append((ix,face,new,dict(original=i,mapped=data,checks=checks)))
    return plan
def apply(d,out):
    changes=plan(d)
    assert [p[3]["original"] for p in changes]==[36,38,40,42,60,488]
    drop=np.concatenate([p[0]for p in changes])
    t=np.concatenate([p[1]for p in changes]);q=np.concatenate([p[2]for p in changes])
    proof=[p[3]for p in changes];notes=[]
    for l in range(3):
        a=windows(d,K,l)
        new=np.vstack([np.delete(a.q,drop,axis=0),q])
        for dtype in ('f4','f2'):
            r=measure(new.astype(dtype).astype('f8'))
            assert r['zero']==r['small']==r['intersections']==0
        rec=a.write(out/'edits',drop,t,q,flat(t),eps=1.e-7)
        notes.append(rec)
    savej(out/'records'/K/'openings.json',dict(changes=proof,files=notes))
if __name__=='__main__':apply(*map(P,sys.argv[1:3]))
