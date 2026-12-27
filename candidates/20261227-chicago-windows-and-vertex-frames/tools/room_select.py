"""Resolve only the isolated openings for which rigid translation is insufficient.
Quantize once for the whole window assembly, with redundant checks on the
joint projection between real reimported levels."""
from room_balance import *
from scipy.spatial import cKDTree
import contextlib
def certify_local(q,y,l):
    if np.max(abs(y-q))>.0012 or y.min()<0 or y.max()>1:return False
    for prec in ('f4','f2'):
        u=y.astype(prec).astype('f8')
        if not (area2(q)*area2(u)>0).all():return False
        if not np.array_equal(np.floor(u*5),np.floor(q*5)):return False
        for i in np.unique(l):
            r=measure(u[l==i])
            if r['intersections']or r['small']:return False
    return True
def calculate(root,out,k,seed,nt=36):
    files,M,Q,q,c,level,x,left=mixed(root,k,'uvPlanR',seed)
    corr=correspond(M)
    rng=np.random.default_rng(382)
    record=[]
    for g in left:
        mask=c==g
        t=q[mask];l=level[mask]
        best=5
        found=None;note=None
        for iteration in range(nt):
            if iteration==0:
                seed_uv=x[mask].copy()
            else:
                d=rng.uniform(-.94,.94,2)/4096.
                step=[.023,.065,.135,.082,.01,.16][iteration%6]
                os.environ['STITCH']=str(step)
                try:
                    with contextlib.redirect_stdout(None):
                        r,y=choice([t[l==i]+d for i in np.unique(l)],True,2,.00102,iteration+7)
                    if r['solver_left']:continue
                    seed_uv=np.concatenate(y)
                except (AssertionError,ValueError):continue
                if not certify_local(t,seed_uv,l):continue
            for join in (0,.035,.119):
                w=seed_uv.copy()
                if join:
                    w=stitch([w],True,join)[0]
                    if not np.array_equal(w.astype('f2'),seed_uv.astype('f2')):continue
                candidate=x.copy()
                candidate[mask]=w
                v=solve_group(q,candidate,mask,corr,0)
                if v is None or not certify_local(t,v,l):continue
                score=np.max(abs(v-t))*4096
                if score<best:
                    found=v;best=score;note=dict(island=g,iteration=iteration,join=join,score=best)
            if best<1.02 and iteration>=3:break
        if found is None:
            print('NO SOLUTION',g,flush=True);return
        x[mask]=found;record.append(note);print('BEST',note,flush=True)
    issue,stats=report(M,q,level,x)
    ok=not issue and all(not v['lost_m2'] and not v['shift_100ppm_m2']for v in stats)
    target=out/('plans'if ok else 'partial')/k
    target.mkdir(parents=True,exist_ok=True)
    np.savez_compressed(target/'Win.npz',**{n:x[level==i]for i,n in enumerate(files)})
    save(out/'records'/(k+'-Win.json'),dict(verified=ok,issues=issue,source=seed,settings=record,projection=stats,
        max_change_px_4096=float(np.max(abs(q-x)))*4096))
if __name__=='__main__':
    for k,seed in [('Columbia/HavemeyerHall','uvPlanC'),('Columbia/SchermerhornHall','uvPlanB')]:
        print(k,flush=True);calculate(Path(sys.argv[1]),Path(sys.argv[2]),k,seed)
