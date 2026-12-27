"""Balance shared arch nodes within their exact binary16 rounding bins.
Keep a hard limit on every valid projection from the previous version.
Re-check after writing actual 32-bit UV coordinates."""
from room_combine import *
from scipy.optimize import linprog
from rays import samples4,points

def correspond(M):
    sample=samples4()
    top=M[0]
    off=0
    t0=[];t1=[];w0=[];w1=[]
    for i,m in enumerate(M[1:]):
        off+=len(M[i].t)
        pos,n,mass=points(m,sample)
        t,d,w=top.closest(pos,n,cutoff=2.1,angle=.97)
        valid=t>=0
        t0.extend(t[valid]);w0.extend(w[valid])
        t1.extend(off+np.repeat(np.arange(len(m.t)),len(sample))[valid])
        w1.extend(np.tile(sample,(len(m.t),1))[valid])
    return np.column_stack([t0,t1]),np.column_stack([w0,-np.asarray(w1)])
def solve_group(q,x,mask,corr,relax=0):
    faces,weights=corr
    keep=mask[faces].any(1)
    faces=faces[keep];weights=weights[keep]
    raw=np.einsum('ij,ijk->ik',weights,q[faces].reshape(-1,6,2))*4096
    eligible=np.max(abs(raw),1)<.4096
    u,ii=np.unique(x[mask].reshape(-1,2),axis=0,return_inverse=True)
    # One variable per shared point, including points joined by stitching.
    slots=np.full(q.shape[:2],-1,int)
    slots[mask]=ii.reshape(-1,3)
    p=np.zeros((len(faces),len(u)+1))
    iw=slots[faces].reshape(-1,6)
    np.add.at(p,(np.arange(len(faces))[:,None],iw),weights)
    p=p[:,:-1]
    prior=np.einsum('ij,ijk->ik',weights,x[faces].reshape(-1,6,2))*4096
    new=u.copy();bin16=u.astype('f2')
    lower=np.nextafter(bin16,np.float16(-2.)).astype('f8')
    upper=np.nextafter(bin16,np.float16(2.)).astype('f8')
    delta=np.maximum(0.00065,0.021*(upper-lower)*2048)
    lo=(lower+bin16.astype('f8'))*2048+delta
    hi=(upper+bin16.astype('f8'))*2048-delta
    lo=np.maximum(lo,np.floor(u*5)*819.2+.00031)
    hi=np.minimum(hi,np.ceil(u*5)*819.2-.00031)
    assert (lo<=hi).all()
    result=[]
    for axis in range(2):
        h=u[:,axis]*4096
        # The prior projection difference is measured at full precision.
        # Enforce a margin for points which previously passed the tolerance.
        error=prior[:,axis]-raw[:,axis]
        m=np.r_[p,-p];rhs=np.r_[-error,error]
        lim=np.maximum(.4085,abs(raw[:,axis])+.00035)
        if not relax:lim[eligible]=.4085
        B=np.c_[m,-np.ones(len(m))]
        wall=np.c_[m,np.zeros(len(m))]
        # Keep misplaced points from getting any worse even when they
        # were already beyond the threshold.
        L=np.r_[lim-prior[:,axis],lim+prior[:,axis]]
        if relax==1:
            z=np.tile(eligible,2);wall=wall[z];L=L[z]
        if relax==2:
            wall=wall[:0];L=L[:0]
        B=np.vstack([B,wall]);rhs=np.r_[rhs,L]
        bounds=list(zip(lo[:,axis]-h,hi[:,axis]-h))+[(0,None)]
        t=linprog(np.r_[np.zeros(len(u)),1.],A_ub=B,b_ub=rhs,bounds=bounds,method='highs')
        if not t.success:return None
        # Limit unnecessary distortion in the directions where the
        # minimax rule permits multiple optima.
        E=np.eye(len(u));limits=t.x[-1]+.00015
        A=np.vstack([np.c_[B[:,:-1],np.zeros((len(B),len(u)))],np.c_[E,-E],np.c_[-E,-E]])
        shift=np.r_[rhs-B[:,-1]*limits,np.zeros(2*len(u))]
        r=linprog(np.r_[np.zeros(len(u)),np.ones(len(u))],A_ub=A,b_ub=shift,
            bounds=bounds[:-1]+[(0,None)]*len(u),method='highs')
        assert r.success
        new[:,axis]=(h+r.x[:len(u)])/4096
        result.append(float(t.x[-1]))
    new=new.astype('f4').astype('f8')
    assert np.array_equal(new.astype('f2'),bin16)
    print('balanced',len(u),len(faces),relax,np.round(result,5).tolist(),flush=True)
    return new[ii.ravel()].reshape(-1,3,2)
def run(root,out,k,seed):
    files,M,Q,q,c,level,x,left=mixed(root,k,'uvPlanR',seed)
    corr=correspond(M)
    for g in left:
        mask=c==g
        for mode in [0,1,2]:
            v=solve_group(q,x,mask,corr,mode)
            if v is not None:break
        if v is None:continue
        x[mask]=v
    issue,stats=report(M,q,level,x)
    ok=not issue and all(not v['lost_m2']and not v['shift_100ppm_m2']for v in stats)
    target=out/('plans'if ok else 'partial')/k
    target.mkdir(parents=True,exist_ok=True)
    np.savez_compressed(target/'Win.npz',**{n:x[level==i]for i,n in enumerate(files)})
    save(out/'records'/(k+'-Win.json'),dict(verified=ok,issues=issue,source=seed,projection=stats,
        max_change_px_4096=float(np.max(abs(q-x)))*4096))
if __name__=='__main__':
    for k,seed in [('Columbia/HavemeyerHall','uvPlanC'),('Columbia/SchermerhornHall','uvPlanB')]:
        print(k,flush=True);run(Path(sys.argv[1]),Path(sys.argv[2]),k,seed)
