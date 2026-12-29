"""Recover the measured low part of the chapel without changing the glazed walls or tower geometry."""
from exact_grade import *
from building_parts import planar,soup,oriented,box,store
from planeaudit import test
from surface import topology
from reveal_study import loose
from support_scan import clusters
K=key('RockefellerChapel')
def spec(d):
    near=asset(d,K,0);mid=asset(d,K,1)
    def inspect(f):
        t=f.tri
        s=t[(abs(t[:,:,2]-.79).max(1)<.001)&(normal(t)[:,2]>.999)]
        lo,hi=bounds(s);shape0=sh.union_all(sh.polygons(s[:,:,:2].round(4)),grid_size=.0001)
        assert abs(shape0.area-1288.325)<.01
        assert abs(lo[2]-hi[2])<.000002
        assert abs(sh.box(*lo[:2],*hi[:2]).area-shape0.area)<.012
        posts=[]
        for y in (10.1271,24.0197):
            m=(t[:,:,0].max(1)<-14.6)&(t[:,:,2].min(1)<.05)&(abs(t[:,:,1].mean(1)-y)<1.)
            x0,x1=bounds(t[m])
            assert x1[2]>6.8
            a=(t[:,:,0].max(1)<-14.6)&(abs(t[:,:,1].mean(1)-y)<1.)&(abs(t[:,:,2].min(1)-20.5214)<.0001)
            u,v=bounds(t[a])
            posts.append(dict(lo=x0.round(4).tolist(),hi=(*x1[:2].round(4),round(u[2],4)),front=round(u[0],4)))
        return lo,hi,posts
    a=inspect(near);b=inspect(mid)
    assert np.max(abs(a[0]-b[0]))<.00001 and np.max(abs(a[1]-b[1]))<.00001 and a[2]==b[2]
    return dict(lo=[*a[0][:2].round(4),0.],hi=[*a[1][:2].round(4),round(a[1][2],7)],annex=a[2])
def wedge(item):
    lo=item['lo'];hi=item['hi']
    t=box(lo,hi)
    mark=(t[:,:,2]==hi[2])&(t[:,:,0]==lo[0])
    assert mark.any()
    t[:,:,0][mark]=item['front']
    return t
def rects(info):
    x,y,z=info['lo'];X,Y,Z=info['hi']
    rect=[(x,y,X,Y)]
    for a,b in [(-37.9223,-36.8729),(-21.1812,-20.1318),(-6.6889,-5.6395),(7.8533,8.9028),(36.638,37.6874)]:
        rect.append((-13.3949,a,x,b))
    rect.extend([(X,36.638,5.4869,37.6874),(-8.9081,Y,-8.0668,40.386),(.1589,Y,1.0002,40.386)])
    rect.extend([(-11.7123,-40.296,-10.0952,y),(-8.8146,-40.386,.9067,y),(2.1873,-40.296,3.8044,y)])
    rect.extend([(X,-37.5975,9.1325,-30.6012),(X,-37.9223,5.4869,-37.5975),(X,-29.5518,6.9825,12.4259)])
    rect.extend([(X,12.4259,13.6893,24.5194),(X,24.5194,5.3467,26.4434),(11.7965,24.5194,13.0116,26.4434),
                 (11.7965,10.5019,13.0116,12.4259),(13.6893,13.7252,15.4887,15.0245),(13.6893,21.9208,15.4887,23.2201)])
    return rect
def make(d):
    f=asset(d,K,2)
    spec0=spec(d)
    T=f.tri.copy()
    assert len(T)==500
    z=(abs(T[:,:,2]).max(1)<.00002)
    assert sum(z)==66
    clean=np.ones(len(T),bool)
    for i in range(2):
        y=(10.1271,24.0197)[i]
        sel=(T[:,:,0].max(1)<-14.63)&(abs(T[:,:,1].mean(1)-y)<1.)
        assert sel.sum()==10,sel.sum()
        clean&=~sel
    base=T[clean&(~z)]
    n=[wedge(i)for i in spec0['annex']]
    plinth=box(spec0['lo'],spec0['hi'])
    def remove_floor(t):return t[(t[:,:,2].max(1)>.001)]
    pieces=remove_floor(np.concatenate([plinth]+n))
    rect=rects(spec0)
    rect.extend([(-14.7035,10.1271,spec0["lo"][0],24.0197)])
    for i,item in enumerate(spec0['annex']):
        x,y,z0=item['lo'];X,Y,Z=item['hi'];r=[10.1271,24.0197][i]
        rect.append((x,y,-14.7035,Y))
        u,v=sorted((r,Y if i else y))
        rect.append((-14.7035,u,X,v))
    P=sh.union_all([sh.box(*v)for v in rect],grid_size=.0001)
    target=sh.union_all(sh.polygons(T[z&clean,:,:2].round(4)),grid_size=.0001)|sh.box(*spec0['lo'][:2],*spec0['hi'][:2])
    for item in spec0['annex']:target|=sh.box(*item['lo'][:2],*item['hi'][:2])
    assert (target^P).area<.00001,((target-P).area,(P-target).area)
    assert abs(sum((X-x)*(Y-y)for x,y,X,Y in rect)-P.area)<.00001
    def floor(x,y,X,Y):
        assert x<X and y<Y
        return planar([[[x,y],[x,Y],[X,Y]],[[X,Y],[X,y],[x,y]]],0.,2,-1)
    bottom=np.concatenate([floor(*v)for v in rect])
    return base,pieces,bottom,dict(profile=spec0,base_rects=rect)
