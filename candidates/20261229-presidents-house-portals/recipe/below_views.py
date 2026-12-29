"""Revisit every alpha-aware back pixel relative to local grading planes."""
from layer_sweep import *
def located(d,k,l,N=448,m=12,el=(1.,8.,28.,55.,84.)):
    a=readmesh(d,k,l)
    items=[(b.p,b.t)for t in TAGS if (b:=readmesh(d,k,l,t)) is not None]
    alpha=texture_a(d,k,l)
    rows=[]
    for e in el:
      for az in np.arange(m)*(360./m):
        ps,step,origin=project(items,az,e,N)
        v=axes(az,e)[:,2]
        z,i=cast(ps[0],a,N,alpha)
        hit=(i>=0)&((a.n@v)[i]<-1.e-5)
        if not hit.any():continue
        f,j=cast(ps[0],a,N,alpha,cull=1)
        valid=hit&(f<z-.00002);y,x=np.where(valid)
        ix=i[valid]
        t=ps[0][a.t[ix],:2]
        mat=np.concatenate((t,np.ones((*t.shape[:2],1))),axis=2).transpose(0,2,1)
        w=np.linalg.solve(mat,np.c_[x+.5,y+.5,np.ones(len(x))][:,:,None])[:,:,0]
        p=np.einsum('ni,nij->nj',w,a.tri[ix])
        r=np.broadcast_to(v,(len(ix),3))
        rows.append(np.c_[p,r,ix,np.full(len(ix),az),np.full(len(ix),e),~np.isfinite(f[valid]),x,y])
    if not rows:return np.empty((0,12))
    return np.vstack(rows)
def summary(p):
    high=p[:,2]>.001
    at=p[:,2]>=-.0001
    planes=[]
    for i,sign in [(0,1),(0,-1),(1,1),(1,-1)]:
        risk=p[:,2]>.02*sign*p[:,i]
        planes.append(dict(axis='xy'[i],slope=sign*.02,above=int(risk.sum()),through=int(p[risk,9].sum())))
    return dict(body_back=len(p),through=int(p[:,9].sum()),above_1mm=int(high.sum()),uncovered_on_flat=int(at.sum()),
      through_above_1mm=int(p[high,9].sum()),z_range_m=(np.round([p[:,2].min(),p[:,2].max()],6).tolist()if len(p)else []),slopes=planes)
if __name__=='__main__':
    d=P(sys.argv[1]);k=key(sys.argv[2]);out=P(sys.argv[3]);out.mkdir(exist_ok=True,parents=True)
    for l in map(int,sys.argv[4] if len(sys.argv)>4 else '2'):
        rows=located(d,k,l)
        np.save(out/(str(l)+'.npy'),rows)
        print(l,summary(rows),flush=True)
