"""Rebuild the piers, tread sides, underside and 32 stone backs without moving the windows or roofs."""
from bart_control import *
from strip_patch import Fitted,rectangle,quad,flat,unsafe
from precision import overlap
from scipy.spatial import cKDTree
from plane_clip import triangulate
from surface import normal
import shapely as sh
def indices(a):
    foot=np.where(a.tri[:,:,2].max(1)<.00005)[0]
    cheek=np.r_[404:410,428:434]
    assert len(foot)==84 and (normal(a.tri[foot])[:,2]<-.99999).all()
    return foot,cheek
def posts(m):
    c,n,u=roots();t=m.tri
    # Each stone is an independent 1.02 x 0.42 x 1.00 m solid in the source.
    a=np.flatnonzero((t[:,:,2].min(1)>22.1999)&(t[:,:,2].max(1)>23.1999))
    C=t[a].mean(1)
    ii=cKDTree(c+1.60*n+[0.,0.,22.7]).query(C)[1]
    for j in range(32):
        use=a[ii==j];q=t[use]-c[j]
        b=np.stack([u[j],n[j],[0.,0.,1.]])
        lim=np.array(bounds(q@b.T))
        assert np.max(abs(lim-[[-.51,1.39,22.2],[.51,1.81,23.2]]))<.00002
        inner=use[normal(q)@n[j]<-.99999]
        upper=use[normal(q)[:,2]>.99999]
        assert len(inner)==len(upper)==2
        yield inner,upper
def zones(a,m):
    foot,cheeks=indices(a)
    steps=np.r_[446:458,460:472]
    chairs=np.r_[286:310]
    drop=np.concatenate([foot,cheeks,steps,chairs])
    assert np.unique(drop).size==144
    used=np.delete(a.q,drop,axis=0)
    f=Fitted(a,np.vstack([used,a.q[8:10]]),1024,3)
    return drop,foot,cheeks,steps,chairs,f
def outer(m,j):
    g=m.group(j)
    pts=m.tri[g]
    lo,hi=np.array(bounds(pts))
    side=1 if lo[1]>0 else -1
    assert np.max(abs(hi-lo-[1.05,.82,16.6]))<.00002
    inner=-29.06 if side<0 else 31.9
    for v in ([1.,0.,0.],[-1.,0.,0.],[0.,side,0.],[0.,0.,1.]):
        n=np.array(v)
        ids=g[normal(pts)@n>.99999]
        p=rectangle(m.tri[ids],n)
        if side<0:p[:,:,1]=np.minimum(p[:,:,1],inner)
        else:p[:,:,1]=np.maximum(p[:,:,1],inner)
        assert np.min(normal(p)@n)>.99999
        yield ids,p,n
def stringer(t):
    n=normal(t)[0]
    x=np.array([-n[1],n[0],0.])
    x/=np.linalg.norm(x)
    z=np.array([0.,0.,1.])
    proj=np.stack([x,z])
    uv=(t@proj.T).reshape(-1,2)
    lo,hi=uv.min(0),uv.max(0)
    p=np.array([[lo[0],lo[1]],[hi[0],lo[1]],[hi[0],hi[1]],[lo[0],hi[1]]])
    station=(t@n).mean()
    assert np.max(abs(t@n-station))<.00002
    panel=quad(p@proj+n*station,n)
    assert abs(np.array(bounds(panel))-np.array(bounds(t))).max()<.00005
    return panel,x
def areas(a,m,foot):
    # Disjoint rectangles. Use M only on the two lines where the original F omitted its piers.
    mid=np.flatnonzero(m.tri[:,:,2].max(1)<.00005)
    plate=[]
    for s in (-1,1):
        x,X=sorted([12.192*s,12.822*s])
        plate.append((sh.box(x,-28.03,X,30.87),[(883,9),(707,8),(590,8),(589,6),(530,6),(471,5),(352,5)],'ribs',a,foot))
    for lo,hi in [(-29.54,-29.06),(31.9,32.38)]:
        plate.append((sh.box(-11.925,lo,11.925,hi),[(477,9),(477,6),(398,7),(318,7),(227,5)],'abutments',m,mid))
    plate.append((sh.box(-10.514,-39.958,10.514,-29.54),[(int(n*21.),int(n*10.4))for n in (13,10,8,7,6,5,4,3)],'porch',a,foot))
    for s in (-1,1):
        x,X=sorted([12.822*s,15.965*s])
        plate.append((sh.box(x,-4.76,X,7.60),[(int(n*12.35),int(n*3.143))for n in (20,18,16,14,12,10,8,6,5,4,3)],'landing',a,foot))
    plane=sh.box(-12.192,-29.06,12.192,31.9)
    domain=sh.union_all([x[0]for x in plate]+[plane])
    tree=sh.union_all(sh.polygons(a.tri[foot,:,:2]),grid_size=.00001)
    assert abs(domain.area-plane.area-sum(x[0].area for x in plate))<1.e-6
    assert tree.difference(domain).area<.0002
    return plate,dict(original_m2=tree.area,raw_extent_m2=domain.area)
def porch(p,donor,ix):
    ref=sh.union_all(sh.polygons(donor.tri[ix,:,:2]),grid_size=.00001)
    slab=ref.intersection(p).simplify(.00001)
    plan=triangulate(slab)[:,::-1]
    assert len(plan)==10
    assert sh.union_all(sh.polygons(plan)).symmetric_difference(slab).area<1.e-6
    return np.dstack([plan,np.zeros(plan.shape[:2])])
def build(d,out):
    a,m=[asset(d,K,l)for l in (2,1)]
    drop,foot,cheeks,steps,chairs,f=zones(a,m)
    T=[a.tri[8:10]];Q=[a.q[8:10]]
    def add(p,s,*args,**kw):
        q=f.patch(s,p,*args,**kw)
        T.append(p);Q.append(q)
    down=np.array([0.,0.,-1.])
    strips,stat=areas(a,m,foot)
    for j,(r,opt,name,donor,ids) in enumerate(strips):
        p=quad(np.c_[sh.get_coordinates(r)[:4],np.zeros(4)],down)
        if name=='porch':p=porch(r,donor,ids)
        add(p,name+' %d'%j,opt,donor,ids,cut=name!='porch')
    piers=list(posts(m))
    for i in (6449,6469,6489,6509):
        for j,(ids,p,n)in enumerate(outer(m,i)):
            if n[2]>.9:opt=[(19,9),(14,7),(9,5),(7,4)]
            else:opt=[(int(k*16.6),max(4,int(k*np.ptp(p.reshape(-1,3),axis=0)[:2].max())))for k in [12,10,8,7,6,5,4,3,2]]
            add(p,'base %d %d'%(i,j),opt,m,ids)
    for i,ids in enumerate(chairs.reshape(-1,6)):
        p=rectangle(a.tri[ids],-down)
        add(p,'seat %d'%i,[(s,s)for s in (78,68,60,52,46,42,38,33,29,24,19)],a,ids,cut=True)
    for i,ids in enumerate(steps.reshape(-1,6)):
        p,x=stringer(a.tri[ids])
        add(p,'stringer %d'%i,[(s*3,s*2)for s in (20,16,12,10,8,6,4)],a,ids,cut=True,axis=x)
    c,n,u=roots()
    for j,(ix,top)in enumerate(piers):
        p=m.tri[ix].copy()
        front=1.68*np.cos(np.pi/8.)
        base=front-.016
        shift=base-1.39+(p[:,:,2]-22.20)*(front-base)
        p+=shift[:,:,None]*n[j]
        add(p,'inner %d'%j,[(s,s)for s in (28,24,21,18,15,12,9,7,5,4)],m,ix,axis=np.array([0.,0.,1.]),offset=.34,depth=.34,direction=-n[j])
    for j,ids in enumerate(cheeks.reshape(-1,3)):
        n=normal(a.tri[ids])[0]
        p=rectangle(a.tri[ids],n)
        assert abs(n[1])>.99999 and sh.union_all(sh.polygons(a.tri[ids][:,:,[0,2]]),grid_size=.00001).symmetric_difference(sh.union_all(sh.polygons(p[:,:,[0,2]]),grid_size=.00001)).area<1.e-7
        add(p,'side %d'%j,[(31,14),(23,10),(16,7),(12,5),(7,4)],a,ids)
    T=np.vstack(T);Q=np.vstack(Q)
    assert len(T)==len(drop) and not any(unsafe(Q))
    assert T[:,:,2].min()>-.00005 and T[:,:,2].max()<23.20005
    used=np.delete(a.q,drop,axis=0)
    for typ in ('f4','f2'):
        r=overlap(np.vstack((used,Q)).astype(typ).astype('f8'))
        assert not r['pairs_gt_1e_minus_9'],r
    rec=a.write(out/'edits',drop.tolist(),T,Q,flat(T),sections=[0]*len(T))
    maps=f.save(out/'edits')
    savej(out/'records'/K/'towers.json',dict(changed=rec,ground=stat,panels=maps))
    print(rec['after'],stat,flush=True)
if __name__=='__main__':build(*map(P,sys.argv[1:3]))
