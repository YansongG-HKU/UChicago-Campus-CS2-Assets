"""Fit four triples of overlapping diamond-section bars together at the eight internal seats."""
from geo import *
from rays import unit
K=key('KentChemicalLaboratory')
def rails(a):
    return [g for g,ix in a.groups.items()if (lambda lo,hi:abs(lo[2]-10.3575)<1.e-5 and abs(hi[2]-10.4425)<1.e-5 and hi[0]-lo[0]>1.)(*bounds(a.tri[ix]))]
def run(src,pair,out):
    a=asset(src,K,0);b=asset(pair,K,0);gs=rails(a);cut=b.group(*rails(b))
    assert len(gs)==12 and 140<=len(cut)<=180,(len(gs),len(cut))
    axes={}
    for i in gs:
        faces=a.group(i);p=np.unique(a.tri[faces].reshape(-1,3),axis=0)
        assert p.shape==(8,3)
        axes[i]=np.stack([p[p[:,0]<p[:,0].mean()],p[p[:,0]>p[:,0].mean()]])
    ends={(i,j):p[j]for i,p in axes.items()for j in range(2)}
    moves={};joins=[]
    for h,v in ends.items():
        for g,u in ends.items():
            if g<=h or np.linalg.norm(v.mean(0)-u.mean(0))>.2:continue
            assert g[1]!=h[1] and h not in moves and g not in moves
            dv=u-v;distance=np.linalg.norm(dv,axis=1)
            assert np.all((distance>.1239)&(distance<.1244)) and np.ptp(dv,0).max()<.00016,(h,g,distance,dv)
            mid=(v+u)/2
            shifts=mid-(v+dv.mean(0)*.5)
            moves[h]=moves[g]=mid
            joins.append(dict(ends=[h,g],overlap_m=distance.tolist(),max_section_distortion_m=float(np.linalg.norm(shifts,axis=1).max())))
    assert len(joins)==8
    t=[];u=[];n=[]
    for i,(p0,p1)in axes.items():
        ix=a.group(i);p=a.tri[ix];q=a.q[ix];v=p.copy();uv=q.copy();keep=np.ones(len(ix),'?')
        # Preserve the original UV slope of each rail by cropping the corner samples
        # along corresponding *quad* edges, including the diagonal's far corner.
        for j,(fr,to)in enumerate([(p0,p1),(p1,p0)]):
            if (i,j) not in moves:continue
            r=moves[i,j]
            present=np.isin(p[:,:,0],fr[:,0])
            assert present.all(1).sum()==2
            keep&=~present.all(1)
            for c in range(4):
                m=np.all(p==fr[c],axis=2)
                v[m]=r[c]
                w=(r[c]-fr[c])@(to[c]-fr[c])/np.sum((to[c]-fr[c])**2)
                assert .026<w<.027
                for f,j0 in zip(*np.where(m&keep[:,None])):
                    m0=np.all(p==to[c],axis=2)
                    nb=(normal(p)@normal(p[[f]])[0]>.99999)[:,None]&m0
                    assert nb.any() and np.ptp(q[nb],0).max()<.00001
                    uv[f,j0]=(1-w)*q[f,j0]+w*q[nb][0]
        t.append(v[keep]);u.append(uv[keep]);n.append(flat(v[keep]))
    xyz=np.vstack(t)
    assert len(xyz)==112
    for ax in range(3):assert np.max(abs(np.array(bounds(xyz))-bounds(b.tri[cut])))<1e-5
    from collections import Counter
    c=Counter(tuple(sorted((tuple(a),tuple(b))))for tri in xyz for a,b in zip(tri,np.roll(tri,1,axis=0)))
    assert set(c.values())=={2}
    info=b.write(out/'edits',cut,xyz,np.vstack(u),np.vstack(n))
    savej(out/'records'/(K+'-braces.json'),dict(groups=gs,update=joins,removed=cut.tolist(),closed_edges=len(c),result=info))
    print(len(joins),info,flush=True)
if __name__=='__main__':run(*map(P,sys.argv[1:4]))
