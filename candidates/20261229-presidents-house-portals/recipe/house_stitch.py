"""Subdivide a long exposed edge only when a reverse directed neighbour already terminates inside it."""
from geo import *
from guard8 import unsafe
from surface import topology
def indices(X,eps=.000015):
    a,b=np.unique(np.rint(X.reshape(-1,3)/eps).astype('i8'),axis=0,return_inverse=True)
    t=b.reshape(-1,3)
    edges=np.stack([t.ravel(),np.roll(t,-1,axis=1).ravel()],1)
    u,i,c=np.unique(np.sort(edges,1),axis=0,return_counts=True,return_index=True)
    return i[c==1]
def resolve(T,Q):
    start=len(T)
    # Do not move isolated endpoints or change an existing UV across a seam.
    # Join coincident survey stations to a common value with a 20 micrometre cap.
    T=T.copy()
    t=T.round(3)
    mask=abs(T-t)<.0000201
    change=np.max(abs(T[mask]-t[mask]))
    T[mask]=t[mask]
    for _ in range(24):
        ids=indices(T)
        if not len(ids):break
        p=T.reshape(-1,3)[ids]
        h=np.roll(T,-1,axis=1).reshape(-1,3)[ids]
        v=h-p
        u=v/np.linalg.norm(v,axis=1)[:,None]
        J=[]
        used=set()
        for k,ix in enumerate(ids):
            row,col=divmod(int(ix),3)
            if row in used:continue
            other=((u@u[k])<-.999999)
            if not other.any():continue
            candidates=np.vstack([h[other],p[other]])
            w=candidates-p[k];L=np.linalg.norm(v[k]);s=w@u[k]
            d=np.linalg.norm(w-s[:,None]*u[k],axis=1)
            m=np.flatnonzero((d<.000008)&(s>.00019)&(s<L-.00019))
            if not len(m):continue
            j=m[np.argmin(abs(s[m]-L*.5))]
            P=candidates[j]
            R=np.roll(T[row],-col,axis=0)
            Q0=np.roll(Q[row],-col,axis=0)
            z=Q0[0]+(Q0[1]-Q0[0])*(s[j]/L)
            idx=[[0,3,2],[3,1,2]]
            new=np.vstack([R,P])[idx]
            uv=np.vstack([Q0,z])[idx]
            if unsafe(uv).any():continue
            if np.min(normal(new)@normal(R[None])[0])<.99999999:continue
            J.append((row,new,uv));used.add(row)
        if not J:break
        r,a,b=zip(*J);r=list(r)
        T=np.vstack([np.delete(T,r,axis=0),*a])
        Q=np.vstack([np.delete(Q,r,axis=0),*b])
    return T,Q,dict(split=len(T)-start,peak_snap_mm=round(float(change*1000.),8))
def prepare(a,drop,T,Q):
    keep=np.delete(np.arange(len(a.tri)),drop)
    u=np.vstack([a.tri[keep],T]);q=np.vstack([a.q[keep],Q])
    before=topology(u.reshape(-1,3),np.arange(3*len(u)).reshape(-1,3))
    # This source uses hard architectural facets. Never discard intentional smooth normals.
    deviation=np.linalg.norm(flat(a.tri[keep])-a.n[keep],axis=2)
    print('corner deviation',deviation.max(),int((deviation>.001).sum()),flush=True)
    assert deviation.max()<.0001
    t,q,note=resolve(u,q)
    after=topology(t.reshape(-1,3),np.arange(3*len(t)).reshape(-1,3))
    note.update(before=before,after=after)
    print(note,flush=True)
    assert after['open_edges']<before['open_edges'] and not any(after[v] for v in ('wrong_pair','collapsed_edges','repeated_triangles'))
    return np.arange(len(a.tri)),t,q,note
