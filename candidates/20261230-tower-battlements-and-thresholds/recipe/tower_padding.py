"""Extend quantisation protection beyond visible islands with no change
to the coverage of a bilinear sample at full, half, or quarter resolution."""
from tower_reveal import *
from masked_views import texture_a,scale
def support(q,f=4):
    s=1024//f
    Q=np.unique(np.vstack([q.astype(t).astype('f8') for t in ['f4','f2']]),axis=0)
    u=np.zeros((s,s),bool)
    for face in Q*s:
        x,y=np.floor(face.min(0)-.5).astype(int);r,t=np.floor(face.max(0)-.5).astype(int)+2
        # Conservative by bounding box, including nonrectangular strips.
        if x>=0 and y>=0 and r<=s and t<=s:u[y:t,x:r]=True
        else:
            yy,xx=np.mgrid[y:t,x:r]
            u[yy%s,xx%s]=True
    return u
def change(d,e,k,dest=None):
    m=raw(d,k,2);a=raw(e,k,2)
    A,B=[texture_a(path,k,2)[::-1].copy()for path in (d,e)]
    post=scale(B,8).astype(int);prior=scale(A,8).astype(int)
    keep=len(a.q)-2*(len(SHELL[k])+len(BARS[k]))
    targets=np.full(prior.shape,-1,int)
    fixed=support(a.q[:keep],8)
    bars=support(a.q[keep+2*len(SHELL[k]):],8)if BARS[k]else np.zeros_like(fixed)
    targets[fixed]=prior[fixed]
    targets[bars]=post[bars]
    Rmask=np.zeros_like(fixed)
    log=[]
    for n,i in enumerate(SHELL[k]):
        y0=keep+2*n
        f=a.q[y0:y0+2]
        g=m.q[i:i+2,::-1]
        h=f[0];u=g[0]
        M=np.linalg.solve(h[1:]-h[0],u[1:]-u[0])
        assert np.max(abs(M-np.rint(M)))<.00001 and np.linalg.det(M)<0.
        C=(u[0]-h[0]@M)*128.
        assert np.max(abs(C-np.rint(C)))<.00001
        inuse=support(f,8)
        y,x=np.where(inuse);xy=np.column_stack((x,y))
        v=np.floor((xy+.5)@M+C).astype(int)%128
        goal=prior[v[:,1],v[:,0]]
        previous=targets[y,x]
        conflict=(previous!=-1)&(goal!=previous)
        blank=np.ones(len(y),bool)
        targets[y[blank],x[blank]]=goal[blank]
        Rmask|=inuse
        log.append(dict(source=i,output=y0,blocks=len(y),wrong=int((goal!=post[y,x]).sum()),incompatible=int(conflict.sum()),conflict_fixed=int((conflict&fixed[y,x]).sum())))
    change=(targets!=post)&(targets>=0)
    saved=np.where(change,targets,post)
    protect=support(a.q,4)
    full=np.repeat(np.repeat(protect,4,0),4,1)
    for f in (1,2):
        full|=np.repeat(np.repeat(support(a.q,f),f,0),f,1)
    I=B.copy();errors=[]
    for y,x in zip(*np.where(change)):
        block=I[y*8:y*8+8,x*8:x*8+8]
        frozen=full[y*8:y*8+8,x*8:x*8+8]
        fixedsum=int(block[frozen].sum());count=int((~frozen).sum())
        need=64*int(saved[y,x])-fixedsum
        corrected=min(max(0,need),255*count)
        if abs(corrected-need)>=32:errors.append((int(x),int(y),count,int(need),int(corrected)))
        if count:
            offsets=corrected//count+np.arange(count)*0
            offsets[:corrected%count]+=1
            block[~frozen]=offsets
    assert np.array_equal(I[full],B[full])
    new=scale(I,8).astype(int)
    stats=dict(return_masks=log,before=int(change.sum()),residual=int((new!=saved).sum()),among_returns=int(((new!=saved)&Rmask).sum()),fixed_count=int(((new!=saved)&fixed).sum()),
        conflict=int(sum(r['incompatible']for r in log)),changed=int((I!=B).sum()),changed_toward_baseline=int(((new!=post)&fixed).sum()),examples=errors[:4])
    print(k,{k:v for k,v in stats.items()if k!='return_masks'},flush=True)
    if dest is None:return stats
    f=texture(a,'BaseColor')
    orig=f.read_bytes();pix=np.array(Image.open(io.BytesIO(orig)))
    pix[:,:,3]=I[::-1]
    payload=compact(encode_png(orig,pix),2)
    if isinstance(payload,tuple):payload=payload[0]
    assert np.array_equal(np.array(Image.open(io.BytesIO(payload))),pix)
    out=dest/'edits'/k/f.name;out.parent.mkdir(exist_ok=True,parents=True)
    with out.open('xb')as s:s.write(payload)
    savej(dest/'records'/k/'gutter.json',stats)
