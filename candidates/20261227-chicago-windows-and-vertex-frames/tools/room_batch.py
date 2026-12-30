"""Island-by-island solver for the residual UV channels. Save plans only where
every level passes both precision checks and the measured cross-LOD guard.
Do not relax any detached room cell, orientation, or projection bound."""
from room_select import *
def verify(q,v,level,room):
    if np.max(abs(v-q))>.00121 or v.min()<0 or v.max()>1:return False
    for t in ('f4','f2'):
        new=v.astype(t).astype('f8')
        if room and not np.array_equal(np.floor(q*5),np.floor(new*5)):return False
        if np.any(area2(new)*area2(q)<=0):return False
        for j in np.unique(level):
            check=measure(new[level==j])
            if check['intersections'] or check['small']:return False
    return True
def make(root,out,k,role,ntry=7):
    record=out/'records'/(k+'-'+role+'.json')
    if record.exists():return
    room=role=='Win'
    data=[fbx(root,k,i,'_'+role)for i in range(3)]
    files=[p.name for p,m in data];models=[m for p,m in data]
    Q=[m.uv for m in models];q=np.concatenate(Q)
    c=components_uv(q);level=np.repeat(np.arange(3),[len(t)for t in Q])
    base=Path('uvPlanR')
    note=j(base/'records'/(k+'-'+role+'.json'))
    def unpack(f):
        with np.load(f)as z:return np.concatenate([z[n]for n in files])
    x=unpack(base/'partial'/k/(role+'.npz'))
    seeds={}
    for tag in ['uvPlanA','uvPlanB','uvPlanC']:
        p=Path(tag)/'plans'/k/(role+'.npz')
        if p.exists():seeds[tag]=unpack(p)
    rng=np.random.default_rng(181)
    corr=correspond(models)if room else None
    missed=[];traces={}
    # Reject any trial adding a poorly registered cast in either adjacent LOD.
    for g in note['missed']:
        mask=c==g
        t=q[mask];l=level[mask]
        best=None;memo=None
        if room:
            faces,weights=corr;choose=mask[faces].any(1)
            z=faces[choose];w=weights[choose];q0=np.einsum('ij,ijk->ik',w,q[z].reshape(-1,6,2))
        def ok(v):
            if not verify(t,v,l,room):return False
            if not room:return True
            cand=x.copy();cand[mask]=v
            uv=np.einsum('ij,ijk->ik',w,cand[z].reshape(-1,6,2))
            same=np.max(abs(q0),1)<=.0001
            return np.max(abs(uv-q0),initial=0)<.00009996 and np.max(abs(uv[same]),initial=0)<.00009996
        def seeds_local():
            for key,s in seeds.items():yield s[mask],key
            for iteration in range(ntry):
                seed=260+iteration
                step=[.035,.08,.16,.012,0.,.235,.052][iteration%7]
                os.environ['STITCH']=str(step)
                d=rng.uniform(-.96,.96,2)/4096 if iteration>=3 else np.zeros(2)
                try:
                    with contextlib.redirect_stdout(None):
                        spec,y=choice([t[l==i]+d for i in np.unique(l)],room,2,.00102,seed)
                    if not spec['solver_left']:yield np.concatenate(y),dict(iteration=iteration,seed=seed,stitch_px=step,offset=d.tolist())
                except (AssertionError,ValueError):continue
        for s,note1 in seeds_local():
            if ok(s):best=s;memo=dict(seed=note1);break
            if not room or len(t)>512 or not verify(t,s,l,room):continue
            for snap in [0,.04,.121]:
                a=s
                if snap:
                    try:a=stitch([s],True,snap)[0]
                    except (AssertionError,ValueError):continue
                    if not np.array_equal(a.astype('f2'),s.astype('f2')):continue
                x1=x.copy();x1[mask]=a
                try:
                    with contextlib.redirect_stdout(None):val=solve_group(q,x1,mask,corr,0)
                except (AssertionError,ValueError):continue
                if val is not None and ok(val):
                    best=val;memo=dict(seed=note1,balance=snap);break
            if best is not None:break
        if best is None:missed.append(g)
        else:
            traces[str(g)]=memo;x[mask]=best
    valid=not missed and verify(q,x,level,room)
    log=dict(verified=valid,unresolved=missed,attempted=len(note['missed']),solved=traces,
       max_change_px4096=float(abs(q-x).max())*4096,levels={n:fields(x[level==i])for i,n in enumerate(files)})
    if room:
        log['projection']=b=projected(models,[x[level==i]for i in range(3)])
        valid &= all(not r['lost_m2']and not r['shift_100ppm_m2']for r in b)
        log['verified']=valid
    dest=out/('plans'if valid else 'partial')/k
    dest.mkdir(exist_ok=True,parents=True)
    np.savez_compressed(dest/(role+'.npz'),**{n:x[level==i]for i,n in enumerate(files)})
    save(record,log)
    print('DONE'if valid else 'OPEN',k,role,log['attempted'],len(missed),sum(r['risky'] for r in log['levels'].values()),flush=True)
def run(root,out,rx,ntry):
    rows=[]
    for file in Path('uvPlanR/records').glob('*/*.json'):
        name=str(file.relative_to(Path("uvPlanR/records")))[:-5]
        k,role=name.rsplit('-',1)
        if not re.search(rx,k):continue
        d=j(file)
        if not d['verified']:rows.append((len(d['missed']),k,role))
    for num,k,role in sorted(rows):
        print('BEGIN',k,role,num,flush=True)
        try:make(root,out,k,role,int(ntry))
        except Exception as e:print('FAILED',k,role,str(e)[:90],flush=True);traceback.print_exc()
if __name__=='__main__':run(*map(Path,sys.argv[1:3]),*sys.argv[3:])
