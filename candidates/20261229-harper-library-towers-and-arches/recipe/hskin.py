"""Build the reveals from actual plate perimeters. Keep pane-to-backing distance at 6 mm."""
from hopening import *
from hnrib import pieces,join_ends
from support_scan import clusters
from edge_class import classify
from planeaudit import test
from rock_mounts import faces_from
def frame_uv(n):
    q=np.array([[[.006,.506],[.244,.506],[.244,.744]],[[.006,.506],[.244,.744],[.006,.744]]])
    return q[np.arange(n)%2]
def outline(v):
    x,t=weld(v.reshape(-1,3),np.arange(v.size//3).reshape(-1,3),.000001)
    e=wire(t)
    return x[e]
def panels(a,opening,res,mode='near'):
    glass,tex,order,note=opening
    panel=singles(a);tri=[];uv=[];owners=[]
    info={}
    for j,idx in panel.items():
        measure=res[j]
        n=measure['direction'];s=measure['maximum']
        v=a.tri[idx].copy();q=a.q[idx].copy()
        if measure['reverse']:
            v=v[:,::-1];q=q[:,::-1]
        if str(j-132132)in note:
            assert (n==[0.,1.,0.]).all()
            v=glass[order==j].copy()
            v[:,:,1]-=.006
            q=q[np.arange(len(v))%2]
        assert np.min(normal(v)@n)>.999
        edge=outline(v)
        sides=[]
        for u,w0 in edge:
            # In the two rear entrance panels the bottom 50 mm lies below
            # the bay. The wall behind is the tower, at Y = 12.3444.
            if j in (65208,65503):
                bay=a.tri[a.groups[measure['owner']]]
                lower=bay[:,:,2].min()
                wall=a.tri[a.groups[21588 if j==65208 else 43588]]
                below=wall[:,:,1].max()
                if min(u[2],w0[2])<lower:
                    lift=[0.,0.,lower-.00004]
                    prev=w0
                    path=[w0,u]
                    if max(u[2],w0[2])>lower:
                        h=u+(w0-u)*((lower-u[2])/(w0[2]-u[2]))
                        path=[w0,h,u]
                    for v0,v1 in zip(path,path[1:]):
                        h=s+.00008 if min(v0[2],v1[2])>=lower-.000002 else v0[1]-below+.00008
                        sides.extend(faces_from([v0,v1,v1-h*n,v0-h*n]))
                    continue
            sides.extend(faces_from([w0,u,u-n*(s+.00008),w0-n*(s+.00008)]))
        # Extend only to the back of the corresponding wall. The front corner
        # count and contour of every exposed panel stay intact.
        tri.extend([v,np.asarray(sides)]);uv.extend([q,frame_uv(len(sides))]);owners.extend([j]*(len(v)+len(sides)))
        info[str(j)]=dict(**{k:x.tolist()if isinstance(x,np.ndarray)else x for k,x in measure.items()},front=len(v),side=len(sides))
    return np.vstack(tri),np.vstack(uv),np.array(owners),info
def footing(a,p):
    on,edge,old=low(a,A)
    basecap=np.zeros(len(a.p),bool);basecap[a.t[old]]=True
    move=on&basecap
    p[move,2]=0.
    assert np.min((normal(p[a.t[edge]])*normal(a.tri[edge])).sum(1))>.999999
    T,Q,note=base(a,A,p);note['moved']=int(move.sum())
    return T,Q,old,note
def prep(d,verbose=True):
    a=asset(d,A,0);w=windows(d,0)
    change,*_=orient_pieces(a.p,a.t)
    flag=np.zeros(len(a.t),bool);flag[change]=True
    assert len(change)==14641
    res=structure(a,flag)
    assert len(res)==181
    op=openings(a,w,flag);T,Q,id,detail=panels(a,op,res)
    parts=pieces(a)
    p,drop,roots=join_ends(a,parts,.0195)
    assert len(drop)==24424 and len(roots)==602
    T0,Q0,flat0,ground=footing(a,p)
    v=a.t.copy();v[flag]=v[flag,::-1]
    tex=a.q.copy();tex[flag]=tex[flag,::-1]
    keep=~flat0;keep[drop]=False
    keep[np.concatenate(list(singles(a).values()))]=False
    owners=np.zeros(len(a.t),int)
    for g,s in a.groups.items():owners[s]=g
    xyz=p[v];used=np.flatnonzero(keep)
    pre=topology(p,v[used],1.e-5)
    print('stone shell',pre,flush=True)
    assert pre['wrong_pair']==0 and pre['repeated_triangles']==0 and pre['collapsed_edges']==0
    full=np.vstack([xyz[used],T,T0])
    q=np.vstack([tex[used],Q,Q0])
    index=np.r_[owners[used],id,np.full(len(T0),-1)]
    note=dict(grade=ground,closed_orientation=len(change),ribs=len(roots),peak_mitre_m=max(r['dist']for r in roots.values()),removed_caps=len(drop),perimeters=detail,trim=op[-1])
    return a,w,full,q,index,op[:2],note
