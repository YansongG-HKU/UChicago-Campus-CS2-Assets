"""Anchor the projecting door mouldings. Clip covered roof tips only inside co-oriented stone."""
from house_internal import *
def returns(a):
    ids=[];T=[];Q=[]
    for base,height in ([(1530,.72),(1614,.72),(1729,.48),(1698,None)] if a.level==0 else [(622,.72),(706,.72),(821,.48),(790,None)]):
        g=a.group(base);t=a.tri[g].copy();q=a.q[g]
        keep=np.ones(len(t),bool)
        if height is None:
            sel=t[:,:,1]>-15.541
            assert abs(t[:,:,1].max()+15.54)<.00005
            t[:,:,1][sel]=-15.5
        else:
            y=t[:,:,2]
            assert abs((y.min()-height)-(.03 if height>.6 else .02))<.00005
            sel=y<y.min()+.00002
            keep=~sel.all(1)
            assert (~keep).sum()==4
            y[sel]=height
        assert not unsafe(q[keep]).any()
        T.append(t[keep]);Q.append(q[keep]);ids.extend(g)
    return ids,np.vstack(T),np.vstack(Q)
def roof_caps(a):
    n=normal(a.tri);areas=np.linalg.norm(np.cross(a.tri[:,1]-a.tri[:,0],a.tri[:,2]-a.tri[:,0]),axis=1)
    cuts=defaultdict(list)
    for val,x,y in test(to_mesh(a.tri))['same']['pairs']:
        ax=abs(n[x]).argmax()
        if abs(n[x,ax])<.999999:continue
        v=float(round(a.tri[x,0,ax],4))
        if v not in (-5.1,-8.1,-8.075,-15.625,-4.75,-7.25):continue
        r,s=sorted([x,y],key=lambda i:areas[i])
        cuts[s].append(r)
    ids=[];T=[];Q=[];loss=0.
    for x,others in sorted(cuts.items()):
        ax=abs(n[x]).argmax()
        coords=np.delete(a.tri,ax,axis=2).round(6)
        clip=sh.union_all(sh.polygons(coords[others]),grid_size=.000001)
        c=sh.Polygon(coords[x])
        p=sh.difference(c,clip,grid_size=.000001).simplify(.000009)
        if c.area-p.area<.00001:continue
        xy=triangulate(p)
        if len(xy):
            M=np.c_[coords[x],np.ones(3)]
            W=np.concatenate([xy,np.ones((*xy.shape[:2],1))],axis=2)@np.linalg.inv(M)
            if np.linalg.det(M)<0:W=W[:,::-1]
            q=W@a.q[x];t=W@a.tri[x]
            assert (normal(t)@n[x]>.99999).all()
            assert not unsafe(q).any(),(x,others,t,q)
            Q.append(q);T.append(t)
        ids.append(x);loss+=c.area-p.area
    assert abs(loss-.036)<.00008,loss
    return ids,np.vstack(T),np.vstack(Q),loss
