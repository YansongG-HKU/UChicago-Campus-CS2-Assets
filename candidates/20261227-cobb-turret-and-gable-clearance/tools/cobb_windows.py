"""Keep the visible union of both rows of the four narrow gable lights.
Remove the intersecting 0.6 m portion from the lower room only."""
from cobb_plan import *
def rebuild(W):
    P=[];Q=[];L=[];note=[]
    for i,g in sorted(W.groups.items()):
        t=W.tri[g];u=W.q[g]
        x,y,z=t.mean((0,1))
        if abs(abs(x)-11.575)>.001 or abs(z-19.675)>.001:continue
        B=next(r for r in W.groups.values() if np.linalg.norm(W.tri[r].mean((0,1))-[x,y,21.45])<.0001)
        top=W.tri[B]
        A=np.stack([t.min((0,1)),t.max((0,1))])
        C=np.stack([top.min((0,1)),top.max((0,1))])
        (l,h),(r,H)=A[:,1:]
        (a,k),(b,U)=C[:,1:]
        assert abs(H-k-.6)<.00001 and l<a<b<r
        # Both old panels are axis-aligned. Outline in the tangent plane.
        ring=[(l,h),(r,h),(r,H),(b,H),(b,k),(a,k),(a,H),(l,H)]
        f=polygon(sh.Polygon(ring),x,x>0)
        p=np.roll(f,1,axis=2)
        q=np.c_[t[:,:,1:].reshape(-1,2),np.ones(6)]
        T=np.linalg.lstsq(q,u.reshape(-1,2),rcond=None)[0]
        assert np.max(abs(q@T-u.reshape(-1,2)))<1.e-6
        tex=np.c_[f[:,:,:2].reshape(-1,2),np.ones(f.size//3)]@T
        assert np.all(tex.min(0)>u.min((0,1))-1.e-6)and np.all(tex.max(0)<u.max((0,1))+1.e-6)
        P.append(p);Q.append(tex.reshape(-1,3,2));L.extend(g)
        note.append(dict(panel=int(i),above=int(B[0]),repeated_m2=float((b-a)*(H-k))))
    assert len(note)==4
    return np.concatenate(P),np.concatenate(Q),L,note
def panes(root,out,l):
    W=asset(root,l,'_Win')
    p,q,L,note=rebuild(asset(root,0,'_Win'))
    assert np.max(abs(p-rebuild(W)[0]))<.00003
    # Preserve the room chart coordinates and all unaffected normals.
    keep=np.ones(len(W.t),bool);keep[L]=False
    Q=np.concatenate([W.q[keep],q])
    assert not unsafe(Q).any()
    for dtype in ['f4','f2']:
        r=measure(Q.astype(dtype).astype('f8'));assert not (r['small'] or r['intersections']),r
    rec=W.write(out/'edits',L,p,q,flat(p))
    return dict(notes=note,changes=rec)
