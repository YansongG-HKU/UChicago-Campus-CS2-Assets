"""Find cap sections of diamond-section stone ribs. Keep original longitudinal planes."""
from base_footprint import *
from surface import topology
from scipy.spatial.distance import cdist
def gather(a,g):
    ids=a.groups[g];w=a.t[ids]
    use,t=np.unique(w.ravel(),return_inverse=True);t=t.reshape(-1,3);p=a.p[use]
    ax=np.argmin([len(np.unique(d.round(4)))for d in p.T])
    mid=(p[:,ax].max()+p[:,ax].min())/2
    fg=np.where(p[:,ax]<mid-.0001)[0]
    bg=np.where(p[:,ax]>mid+.0001)[0]
    assert len(fg)==len(bg)
    project=np.eye(3);project[ax,ax]=0.
    dist=cdist(p[fg]@project,p[bg]@project)
    assert dist.min(1).max()<.00001 and len(np.unique(dist.argmin(1)))==len(fg)
    bg=bg[dist.argmin(1)]
    caps=abs(normal(p[t])[:,ax])<.00025
    assert caps.sum()==len(ids)//3,(caps.sum(),len(ids))
    labels=np.full(len(p),-1,int);label=np.arange(len(fg))
    labels[fg]=labels[bg]=label
    pertriangle=labels[t[caps]].max(1)
    assert np.min(pertriangle)>=0
    assert ((labels[t[caps]]==pertriangle[:,None])|(labels[t[caps]]==-1)).all()
    info=[]
    neighbors={}
    for face in t[~caps]:
        side=face[labels[face]<0]
        if len(side)==2:
            for i,j in [side,side[::-1]]:
                assert neighbors.get(i,j)==j
                neighbors[i]=j
    planes=np.delete(np.eye(3),ax,axis=0)
    for i,(u,v)in enumerate(zip(fg,bg)):
        C=(p[u]+p[v])*.5
        ix=np.where(caps)[0][pertriangle==i]
        pts=np.unique(t[ix]);pts=pts[labels[pts]==-1]
        assert len(pts)==len(ix)and len(pts)in(2,4),(len(pts),len(ix))
        if len(pts)==2:continue
        r=p[pts]-C;L=np.linalg.norm(r,axis=1)
        assert abs(r[:,ax]).max()<.00001
        u0=r/L[:,None];rel=u0@u0.T
        assert (rel.min(1)<-.99999).all()
        i1=np.where(rel[0]<-.99999)[0][0];i2,i3=sorted(set(range(4))-{0,i1})
        if rel[0,i2]<0:i2,i3=i3,i2
        pairs=np.array([[0,i2],[i1,i3]])
        # Intersect actual side arrises in the arch plane, including
        # the original nonuniform scale, instead of guessing a radius.
        hit=[]
        for x,y in pairs:
            u1,v1=pts[[x,y]]
            a0,b0=p[[u1,v1]];d1=p[neighbors[u1]]-a0;d2=p[neighbors[v1]]-b0
            J=planes@np.stack([d1,-d2],1)
            assert abs(np.linalg.det(J))>1.e-9
            f0,g0=np.linalg.solve(J,planes@(b0-a0))
            cand=.5*(a0+f0*d1+b0+g0*d2)
            hit.append(cand)
        mv=np.max(np.linalg.norm(p[pts[pairs]]-np.asarray(hit)[:,None,:],axis=-1))
        info.append(dict(xyz=np.array(hit),distance=mv,change=use[pts[pairs]],removed=ids[ix],center=C,
            angle=np.arccos(np.clip(rel[0,i2],-1,1))*180/np.pi))
    return info
def join_ends(a,parts,limit=.016):
 p=a.p.copy()
 gone=set();groups={}
 for g,seq in parts.items():
    cut=[];change=[]
    for z in seq:
        if z['distance']>limit:continue
        p[z['change']]=z['xyz'][:,None,:]
        cut.extend(z['removed']);change.append(z)
    ids=np.setdiff1d(a.groups[g],cut);T=p[a.t[ids]]
    if len(ids)==0:continue
    dot=(normal(T)*normal(a.tri[ids])).sum(1)
    if dot.min()<.999999:
        print('bad',g,dot.min(),len(change));p[np.unique(a.t[a.groups[g]])]=a.p[np.unique(a.t[a.groups[g]])];continue
    if cut:
        groups[g]=dict(stations=len(change),angle=np.max([z['angle']for z in change]),dist=np.max([z['distance']for z in change]),min_dot=dot.min())
        gone.update(cut)
 return p,np.array(sorted(gone),int),groups
