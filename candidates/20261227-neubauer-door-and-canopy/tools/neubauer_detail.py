"""Neubauer • remove buried window units only after testing the source.
Retain original rail inclinations and the three measured tread elevations."""
from neubauer_plan import *
from blaine_detail import frame
def latent(W,M):
    g=[];n=0
    for i,r in W.groups.items():
        t=W.tri[r]
        if not inside(t):continue
        p=t.mean(1)
        q=np.concatenate([p*(1.-a)+t[:,b]*a for a in [0.,.25,.5,.75,.95]for b in range(3)])
        T=np.array([[np.cos(th),np.sin(th),h]for th in np.arange(32)*np.pi/16. for h in [-.92,0.,.23,.54,.92]])
        D=np.tile(T,(len(q),1));P=np.repeat(q,len(T),axis=0)
        j=M.cast(P+.0005*D,D)[0]
        assert np.min(j)>=0,(i,len(j[j<0]))
        n+=len(j)
        g.extend(r)
    assert len(g)==20
    return np.array(g),n
def rails(m):
    for i,r in m.groups.items():
        t=m.tri[r]
        S=np.ptp(t,axis=(0,1));L,R=sorted(S[:2])
        if ((len(r)==2 and L<.0001 and .099<S[2]<.101) or (len(r)==12 and ((.099<L<.101 and .099<S[2]<.101)or (.054<L<.056 and .054<S[2]<.056))))and R>.2:
            yield r,t.mean((0,1)),S
def sash(root,m,sel):
    near=asset(root,0)
    T=list(rails(near));A=[row for row in T if row[2][-1]>.08];B=list(rails(m))
    d,I=cKDTree([p for r,p,H in A]).query([p-[0,0,.05] for r,p,H in B])
    assert len(T)==324 and len(A)==len(B)==len(set(I))==108 and d.max()<.00001
    for r,p,H in B:sel[r]=True
    # The middle crossbars were 50 mm high and lacked returns. Reuse
    # both outer bevels of each original member. Ends meet
    # solid jambs. The two narrow members were entirely missing in LOD1.
    ids=[]
    for r,p,H in T:
        v=near.tri[r];N=normal(v)
        axis=H[:2].argmin()
        # All openings in the east, west and north/south elevations
        # face away from the origin in the short-axis direction, except
        # the two courtyard returns. Use the actual glazing normals.
        ids.append((r,p,H,N,axis))
    w=asset(root,0,'_Win')
    C=np.array([w.tri[r].mean((0,1)) for r in w.groups.values()])
    U=np.array([normal(w.tri[r])[0] for r in w.groups.values()])
    E=[]
    for r,p,H,N,k in ids:
        near_light=np.linalg.norm(C-p,axis=1).argmin()
        n=U[near_light]
        assert abs(n[k])>.999
        use=(N@n>.58)
        assert use.sum()==4,(p,H,N)
        E.extend(r[use])
    return near.tri[E],near.q[E]
def references(near):
    T={}
    for r in near.groups.values():
        if len(r)!=48:continue
        q=near.tri[r]
        b=(q.min((0,1))+q.max((0,1)))*.5
        T[tuple(b)]=q
    assert len(T)==106
    return np.array(list(T.keys())),list(T.values())
def shape(t,T,V):
    n=normal(t)[0];h=np.cross([0.,0.,1.],n)
    basis=np.stack([h,[0.,0.,1.],n])
    c=(t.min((0,1))+t.max((0,1)))*.5
    d=np.linalg.norm(T-c,axis=1);k=d.argmin()
    if d[k]>.03:
        assert abs(t[:,:,0].mean()+8.355)<.001
        return frame(t)
    # The moulding apex and inner return are copied from the 48-face
    # profile, including the original opening. One slope on the outside
    # runs directly to the masonry. Do not expose the cross-section ends.
    P=V[k]@basis.T
    lo,hi=P.min((0,1)),P.max((0,1))
    assert abs(hi[2]-lo[2]-.16)<.00001
    corners=np.array([[-1.,-1.],[1.,-1.],[1.,1.],[-1.,1.]])
    def ring(w,z):
        p=corners*((hi[:2]-lo[:2])*.5-.08+w)+(hi[:2]+lo[:2])*.5
        return np.c_[p,np.full(4,z)]@basis
    a=ring(.08,lo[2]+.003)
    b=ring(0.,hi[2])
    c=ring(-.08,hi[2]-.08)
    d=ring(.002,lo[2]+.003)
    q=np.concatenate([link(a,b),link(b,c),link(c,d)])
    q[:,:,2]=np.maximum(q[:,:,2],0.)
    return q
def body(root,out,l):
    m=asset(root,l)
    w=asset(root,l,'_Win')
    B=len(m.t)-len(w.t)
    p=m.tri[:B].copy()
    d,i=cKDTree(m.tri[B:].mean(1)).query(w.tri.mean(1))
    assert len(np.unique(i))==208 and abs(d-.018).max()<.00001
    err=abs(m.tri[B+i]-w.tri+.018*normal(w.tri)[:,None,:]).max()
    assert err<.00001
    exterior=np.concatenate([w.tri[r] for r in w.groups.values()if not inside(w.tri[r])])
    hidden,n=latent(w,mesh(np.concatenate([m.tri,floor(),exterior])))
    win=w.write(out/'edits',hidden,[],[],[])
    sel=np.zeros(len(m.t),bool);sel[B:]=True
    for i in [[7272,8251],[3418,3909]][l]:
        q=m.group(i)
        assert len(q)==44 and abs(p[q,:,2].max()-.42)<.0001
        sel[q]=True
    if l:T,V=references(asset(root,0))
    add=[stairs(),posts(),rosettes(),jamb()]
    back=[skin(),floor()];counts=Counter()
    # Re-seat the horizontal trim just inside each gable end.
    for i,g in m.groups.items():
        if i>=B or sel[g].any():continue
        t=p[g];N=normal(t)
        lo=t.min((0,1));hi=t.max((0,1))
        span=hi-lo
        if len(g)==12 and lo[2]>12. and max(span[:2])>2.65 and .15<min(span[:2])<.25:
            axis=span[:2].argmax()
            u=t[:,:,axis]
            p[g,:,axis]=u+np.where(u<u.mean(),.006,-.006)
            counts['gable_ends']+=1
        if l and len(g) in (16,20,24)and np.ptp(N,axis=0).max()<.0001:
            # At two doorways only, a moulding had slipped below grade.
            tile=t.copy();tile[:,:,2]=np.maximum(tile[:,:,2],0.)
            add.append(shape(tile,T,V));sel[g]=True;counts['frame']+=1
    z=p[:,:,2]
    v=(z<-.001)
    assert v.any() and np.max(abs(z[v]))<.041
    z[v]=0.
    if not l:assert np.sum(v.any(1))==4
    assert counts['gable_ends']==15 and counts['frame']==108*l
    if l:
        cross,tex=sash(root,m,sel);counts['sash_triangles']=len(cross)
    assert not unsafe(m.q[~sel]).any()
    q=voids(p);assert len(q)==2
    H=np.stack([r[0]for r in q])
    R=np.concatenate(add);V=np.concatenate(back)
    idx=np.where((abs(p-m.tri[:B]).max((1,2))>.0000001)&~sel[:B])[0]
    A=np.concatenate([p[idx],R,V,H])
    Q=np.concatenate([m.q[idx],uv(R),uv(V,False),uv_arc(H)])
    if l:
        A=np.concatenate([A,cross]);Q=np.concatenate([Q,tex])
    assert not unsafe(Q).any()
    rec=m.write(out/'edits',np.r_[idx,np.where(sel)[0]],A,Q,flat(A),eps=.0000001)
    return dict(body=rec,window=win,internal_rays=n,removed_internal=list(map(int,hidden)),counts=dict(counts),
                support_cards=len(w.t),recess_residual_m=float(err),spandrels=len(H),clipped_sills=int(np.sum(v.any(1))))
if __name__=='__main__':
    root,out=map(Path,sys.argv[1:3])
    save(out/'neubauer.json',dict(levels=[body(root,out,l)for l in [0,1]]))
