from hanchors import *
from edge_class import impacts,edge_score
def cut_check(t,y):
    src,w=soup(t),soup(y)
    i,j,p=impacts(src,w);n=0
    if len(i):n=int((edge_score(w,j,p)>.0001).sum())
    return n,len(impacts(w,src)[0])
def local_adjust(T,G,Y,t,operations):
    lb,live=dividing(T)
    # Restrict the depth extension of the arched supports to their two feet
    # where the adjoining panes reach close to the middle of an arch.
    fix=[];b=soup(T[live])
    for op in operations:
        ix=np.where(G==op['group'])[0]
        if len(ix)!=132 or len(np.where(lb==lb[ix[0]])[0])!=1404:continue
        s=np.flatnonzero(lb==lb[ix[0]])
        lo,hi=bounds(T[s]);left=int(op['group']);t[ix]=T[ix]
        # The two feet at the *outer* edges of the whole three-light unit
        # are clear of the adjacent windows. Check the full projected span.
        peers=[]
        for g in np.unique(G[s]):
            u=s[G[s]==g];x,y=bounds(T[u])
            if len(u)!=132 or min(x[0]-lo[0],hi[0]-y[0])>.001:continue
            q=T[u].copy();n=np.array(op['toward'])
            d=q@n;root=q[:,:,2]
            r=(q[:,:,0]<lo[0]+.15)|(q[:,:,0]>hi[0]-.15)
            active=r&(abs(d-d.min())<.00004)&(root<root.min()+.12)
            assert active.any()
            z=q[active]
            f,h,_=b.cast(z,np.broadcast_to(-n,z.shape))
            assert (f>=0).all() and (abs(h-op['distance'])<.00001).all()
            q[active]-=n*(h[:,None]+.00010)
            cos=np.min((normal(q)*normal(T[u])).sum(1))
            assert cut_check(q,Y)==(0,0)and cos>.75,(int(g),cut_check(q,Y),cos)
            t[u]=q;fix.append(dict(g=int(g),count=int(active.sum()),cosine=float(cos)))
            peers.append(int(g))
        assert len(peers)==2 and left in peers
        op['terminal_only']=peers
    return fix
def second(t,G,y):
    lb,live=dividing(t)
    b=soup(t[live]);info=[]
    for g in np.unique(lb[~live]):
        ix=np.flatnonzero(lb==g);v=t[ix]
        if len(ix)==164:
            primary=int(np.min(G[ix]));s=ix[G[ix]==primary]
            assert len(s)==104
            n=np.array([0.,np.sign(v[:,:,1].mean()),0.])
            part=t[s];r=abs(part@n-np.min(part@n))<.000015
            mask=r&(part[:,:,2]-part[:,:,2].min()<.03)
            p=part[mask];i,h,_=b.cast(p,np.broadcast_to(-n,p.shape))
            print('corners',primary,len(s),h.round(5),flush=True)
            assert (i>=0).all() and h.min()>.0001 and h.max()<.18
            part[mask]-=n*(h[:,None]+.00006)
        elif len(ix)==132:
            main=int(G[ix[0]])
            orient=normal(t[G==main-1])[0]
            n=np.eye(3)[np.argmax(abs(orient))]*np.sign(orient[np.argmax(abs(orient))]);s=ix
            part=t[s];r=abs(part@n-np.min(part@n))<.000015
            p=part[r];i,h,_=b.cast(p,np.broadcast_to(-n,p.shape))
            print('hood',main,n,'dist',np.percentile(h,[0,5,50,100]),flush=True)
            assert (i>=0).all() and h.min()>.0001 and h.max()<.4
            part[r]-=n*(h[:,None]+.00008)
            primary=main
        else:
            print('urgent',g,len(v),desc(v),flush=True);continue
        c=np.min((normal(part)*normal(t[s])).sum(1))
        assert c>.20,(primary,c)
        t[s]=part
        info.append(dict(assembly=primary,minimum_m=float(h.min()),maximum_m=float(h.max()),cosine=float(c)))
    return info
def fix_h(T,Q,G,Y):
    t,ops=brace(T,Q,G,Y,False)
    fix=local_adjust(T,G,Y,t,ops)
    detail=second(t,G,Y)
    return t,dict(outer=ops,feet=fix,additional=detail)
