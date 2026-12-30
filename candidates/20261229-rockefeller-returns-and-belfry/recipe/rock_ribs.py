"""Find cap sections of diamond-section stone ribs. Keep original longitudinal planes."""
from base_footprint import *
from rock_backs import backs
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
def gatherall(a):
 clean={}
 for g,f in a.groups.items():
    if len(f)not in (144,192,228):continue
    try:seq=gather(a,g)
    except AssertionError as e:
        print('skip',g,len(f),e,flush=True);continue
    clean[g]=seq
 return clean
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
def build(d,l,out,limit=.016):
    a=asset(d,B,l)
    n,e,old=low(a,B);info={}
    assert n.sum()==234 and old.sum()==158
    assert (abs(a.p[n,2]-.02999)<.00005).sum()==230
    if l==1:
        parts=gatherall(a)
        assert len(parts)==189
        p,drop,groups=join_ends(a,parts,limit)
        ribs=np.sort(np.concatenate([a.groups[j] for j in groups]))
        selected=np.setdiff1d(ribs,drop)
        inc=p[a.t[selected]]
        dot=(normal(inc)*normal(a.tri[selected])).sum(1)
        # Both sides of every removed cap meet along the same edge.
        # Check in welded coordinates at a stricter tolerance than the usual screen.
        orig=topology(a.p,a.t[ribs],1.e-6)
        new=topology(p,a.t[selected],1.e-6)
        assert dot.min()>.999999 and not any(new[tag]for tag in ['open_edges','wrong_pair','repeated_triangles','collapsed_edges'])
        assert new['multiple_owners']<orig['multiple_owners']
        info.update(cap_limit_m=limit,cap_faces_removed=len(drop),reworked_ribs=len(groups),ribs={str(int(k)):v for k,v in groups.items()},
                before=orig,after=new,peak_m=max(y['dist'] for y in groups.values()),minimum_dot=dot.min())
        remove=ribs
    else:
        p=a.p.copy();remove=np.array([],int);selected=remove
    p[n,2]=0.
    assert (normal(p[a.t[e]])*normal(a.tri[e])).sum(1).min()>.99999999
    piers,info["rear_stations"]=backs(a,p,l)
    T,Q,note=base(a,B,p)
    info['grade']=note
    # Use the original chart and triangle order within each visible side.
    # The sleeve and foot interfaces retain their exact external perimeter.
    changed=np.union1d(selected,np.union1d(np.where(e)[0],np.setdiff1d(piers,np.where(old)[0])))
    T1=p[a.t[changed]]
    uv=np.concatenate([a.q[changed],Q])
    xyz=np.vstack([T1,T])
    assert ((a.n[changed]*flat(T1)).sum(2)>.9999).all()
    retire=np.union1d(np.union1d(piers,remove),np.where(e|old)[0])
    info['edit']=a.write(out/'edits',retire,xyz,uv,flat(xyz),eps=1.e-8)
    print(l,note,info['edit'],flush=True)
    savej(out/'records'/('masonry'+str(l)+'.json'),info)
if __name__=='__main__':
    for l in (1,0):build(P(sys.argv[1]),l,P(sys.argv[2]),float(sys.argv[3])if len(sys.argv)>3 else .016)
