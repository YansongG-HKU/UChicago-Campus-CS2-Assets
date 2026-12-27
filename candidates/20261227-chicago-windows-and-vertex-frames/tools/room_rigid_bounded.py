"""Preserve UV continuity across all levels by translating whole UV components.
The texture itself never changes. Guard both Float32 and a test roundtrip to binary16."""
from room_islands import *
def axis_steps(q,bound):
    x=np.unique(q)
    half=x.astype('f2')
    knots=[-bound,bound]
    for sign in (-1,1):
        u=half
        for _ in range(32):
            v=np.nextafter(u,np.float16(2*sign))
            d=(u.astype(float)+v.astype(float))/2-x
            knots.extend(d[abs(d)<bound].tolist())
            if min(abs(d))>bound:break
            u=v
    k=np.unique(knots);d=(k[:-1]+k[1:])/2
    v=np.r_[0.,d[np.diff(k)>4.e-7]]
    return v[np.argsort(abs(v))]
def search(a,levels,room,bound):
    r=np.unique(a.reshape(-1,2),axis=0)
    sign=np.sign(area2(a))
    axes=[]
    for i in range(2):
        x=r[:,i]
        opts=axis_steps(x,bound)
        if len(opts)>189:opts=np.unique(np.r_[opts[:100],np.linspace(-bound,bound,89)])
        z=(opts[:,None]+x).astype('f4').astype('f8');h=z.astype('f2').astype('f8')
        m=((z>0)&(z<1)&(h>=0)&(h<=1))
        if room:m&=(np.floor(h*5)==np.floor(x[None]*5))&(np.floor(z*5)==np.floor(x[None]*5))
        axes.append(opts[m.all(1)])
    if any(not len(x) for x in axes):return
    candidates=np.stack(np.meshgrid(*axes),-1).reshape(-1,2)
    candidates=candidates[np.argsort(np.sum(candidates**2,axis=1))]
    # Test the signed determinant for all faces and only then query intersections.
    n=max(16,min(96,14000//len(a)))
    subsets=[levels==v for v in np.unique(levels)]
    checked=0
    for j in range(0,len(candidates),n):
        opts=candidates[j:j+n]
        f=(a[None]+opts[:,None,None,:]).astype('f4')
        h=f.astype('f2').astype('f8')
        u=h[:,:,1]-h[:,:,0];v=h[:,:,2]-h[:,:,0]
        live=((u[:,:,0]*v[:,:,1]-u[:,:,1]*v[:,:,0])*sign>2.01e-9).all(1)
        for i in np.flatnonzero(live):
            v=f[i].astype('f8')
            if (area2(v)*sign<=2.01e-9).any():continue
            checked+=1
            if checked>72:return
            if not any(measure(q[k])['intersections']for q in (h[i],v)for k in subsets):return v
def rigid(root,k,role,names,out,bound):
    before=collect(root,k,names);q=np.concatenate(before)
    level=np.repeat(np.arange(len(names)),[len(a)for a in before])
    groups=components_uv(q);bad=problems(before)
    if role=='Win':bad|=np.any(np.floor(q*5)!=np.floor(q.astype('f2').astype('f8')*5),axis=(1,2))
    after=q.copy()
    missed=[]
    want=np.unique(groups[bad])
    steps=[]
    for g in want:
        i=groups==g
        v=search(q[i],level[i],role=='Win',bound)
        if v is None:missed.append(int(g))
        else:
            after[i]=v
            steps.append(dict(component=int(g),delta=np.median(v-q[i],(0,1)).tolist(),faces=len(v)))
    final=[after[level==i]for i in range(len(before))]
    valid=not missed;log={}
    for n,a,b in zip(names,before,final):
        stat=fields(b)
        for code,prec in [('actual','f4'),('simulated','f2')]:
            z=b.astype(prec).astype('f8')
            if role=='Win' and not np.array_equal(np.floor(a*5),np.floor(z*5)):valid=False
            if stat[code]['small'] or stat[code]['intersections'] or stat['risky'] or (area2(a)*area2(z)<=0).any():valid=False
        log[n]=stat
    record=dict(verified=valid,before=int(bad.sum()),islands=len(want),missed=missed,bound=bound,translations=steps,levels=log,
            max_change_px_4096=float(np.max(abs(after-q)))*4096)
    if valid and role=='Win' and len(names)==3:
        mats=[fbx(root,k,i,'_Win') for i in range(3)]
        mapping=dict(zip(names,final))
        record['projection']=projected([b for a,b in mats],[mapping[a.name]for a,b in mats])
    dest=out/('plans'if valid else 'partial')/k
    dest.mkdir(exist_ok=True,parents=True)
    np.savez_compressed(dest/(role+'.npz'),**dict(zip(names,final)))
    save(out/'records'/(k+'-'+role+'.json'),record)
    print('OK'if valid else 'OPEN',k,role,int(bad.sum()),len(want),len(missed),round(record['max_change_px_4096'],3),[e['lost_m2']for e in record.get('projection',[])],flush=True)
def main(root,out,survey,rx='.',bound='1.22'):
    for k,rows in sorted(j(survey).items()):
        if not re.search(rx,k):continue
        for role in ('Win','Gra'):
            names=sorted(n for n in rows if n.endswith('_'+role+'.fbx'))
            if not any(rows[n]['risky'] or rows[n][p]['small'] or rows[n][p]['intersections']for n in names for p in ['actual','simulated']):continue
            if (out/'records'/(k+'-'+role+'.json')).exists():continue
            try:rigid(root,k,role,names,out,float(bound)/4096)
            except Exception as e:print("ERROR",k,role,repr(e),flush=True);traceback.print_exc()
if __name__=='__main__':main(*map(Path,sys.argv[1:4]),*sys.argv[4:])
