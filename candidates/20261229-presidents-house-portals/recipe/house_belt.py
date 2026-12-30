"""Construct attached profiles on a closed stair core. Preserve the original sloping roof intersections."""
from house_hull import *
def on_face(lo,hi,ax):
    b=extract(block(lo,hi))
    return b[normal(b)[:,ax]<.9999]
def portal(m,ax,tol=.03):
    outer,inner,h=(([622,706],-15.5,.72)if ax==1 else ([821],-7.6,.48))
    coords,front=profile(m,outer,ax,tol)
    coords[[0,-1],1]=h
    if ax==1:coords=coords[:,::-1]
    p=extract(prism(coords,front,inner,ax))
    n=normal(p)
    return p[(n[:,ax]<.999)&(n[:,2]>-.999)]
def design(d,tol=.035,keep=0):
    a,m,b=[asset(d,K,l)for l in (2,1,0)]
    T=a.tri.round(4)
    t=lambda i:T[a.group(i)]
    p=t(6).reshape(-1,3)
    r=p[(p[:,2]==10.3)|(p[:,2]==19.)]
    roof=hull(r)
    assert roof.num_tri()==8
    blocks={0:block([-7.6,-15.5,0.],[6.4,8.5,10.3]),1:block([2.4,8.5,0.],[6.4,15.5,7.]),6:roof}
    for i,g in sorted(a.groups.items()):
        if i not in blocks and len(g)>=8:blocks[i]=hull(T[g])
    core=[blocks[i]for i in (0,1,32,6,44,21,27)]
    for i,j,ax in [(796,1704,0),(929,1837,1)]:
        s=stairs(m,i,ax)
        sn=stairs(b,j,ax)
        assert (s-sn).is_empty() and (sn-s).is_empty()
        core.append(s)
    parts={}
    for i in (49,61,73,85,97):
        ch=unite([blocks[i],blocks[i+6]])
        if i==73 and keep:core.append(ch)
        else:parts['tower%d'%i]=extract(ch)
    C=unite(core)
    parts['base']=extract(C)
    # Open only into the solid wall at the exact location of the previous card.
    for i in (60,72,84,109,110):
        lo,hi=bounds(t(i))
        if i in (60,72):hi[0]=-8.
        elif i==84:hi[0]=-7.05
        elif i==109:hi[1]=-15.5
        else:hi[1]=-15.625
        parts['bay%d'%i]=on_face(lo,hi,0 if i<100 else 1)
    for ax in (1,0):parts['door%d'%ax]=portal(m,ax,tol)
    # Verify that each internal sole lies under a positive clearance inside the core.
    for i in [85,97,73]:
        name='tower%d'%i
        x=parts[name];a0=x[:,:,2].min()
        mask=x[:,:,2].max(1)<=a0+.00002
        assert mask.sum()==2 and (normal(x[mask])[:,2]<-.99999).all()
        lo,hi=bounds(x[mask]);guard=block(lo-.0009,hi+.0009)
        assert (guard-C).is_empty(),i
        parts[name]=x[~mask]
    belt=m.tri[m.group(481)]
    assert np.max(abs(np.asarray(bounds(belt))-[[-7.73,-15.41,5.48],[-7.55,8.41,5.72]]))<.00002
    parts['belt']=on_face(np.array([-7.73,-15.41,5.48]),np.array([-7.6,8.41,5.72]),0)
    return parts
