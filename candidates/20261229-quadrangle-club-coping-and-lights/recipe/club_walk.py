"""Local fit at the 0.92 m landing. Do not change the threshold, stair nosings or outer datum.
The two returns and door plane come from the reimported wall, not survey heights.
"""
from geo import *
from club_lintel import K
from plane_clip import triangulate
from guard8 import unsafe
import shapely as sh
def approach(a):
    T=a.tri
    level=np.where((abs(T[:,:,2]-.92).max(1)<.00001)&(T[:,:,1].min(1)>14.199))[0]
    assert len(level)==2
    u=T[level]
    assert np.max(np.abs(np.array(bounds(u))-[[-2.35,14.2,.92],[2.35,15.2,.92]]))<.00002
    x=a.p
    rear=np.flatnonzero((abs(x[:,1]-14.2)<.00005)&(abs(x[:,2]-.92)<.00005)&(abs(abs(x[:,0])-2.35)<.00005))
    assert len(rear)==2
    sides=np.setdiff1d(np.flatnonzero(np.isin(a.t,rear).any(1)),level)
    pos=T[sides].copy()
    mask=np.isin(a.t[sides],rear)
    pos[mask,1]=14.10
    earlier=normal(T[sides])
    assert (earlier*normal(pos)).sum(1).min()>.993
    # Both ends of the return are constrained by the old joist, wall and door.
    deck=np.where((abs(T[:,:,1]-14.10).max(1)<.00001)&(normal(T)[:,1]>.99999))[0]
    assert len(deck)>1
    outline=[(-2.35,14.10),(-1.15,14.10),(1.15,14.10),(2.35,14.10),(2.35,15.2),(-2.35,15.2)]
    if a.level<2:
        sill=np.where((abs(T[:,:,2]-.15).max(1)<.00005)&(normal(T)[:,2]>.99999)&(T[:,:,1].min(1)>13.619)&(T[:,:,1].max(1)<14.101)&(abs(T[:,:,0]).max(1)<1.1501))[0]
        assert len(sill)==2 and abs(np.array(bounds(T[sill]))-[[-1.15,13.62,.15],[1.15,14.1,.15]]).max()<.00003
        outline[2:2]=[(-1.15,13.62),(1.15,13.62)]
    else:
        outline=outline[:1]+outline[3:]
    # The existing 4.7 m wide landing continues to the physical station of the facade.
    # Preserve the original footprint. Tilt only the concealed rear of the top step by 100 mm.
    poly=sh.Polygon(outline)
    xy=triangulate(poly)
    assert abs(sh.union_all(sh.polygons(xy)).area-poly.area)<1.e-7
    top=np.dstack((xy,np.full((*xy.shape[:2],1),.92)))
    q=a.q[level]
    coords=u[:,:,:2].reshape(-1,2)
    X=np.c_[coords,np.ones(6)]
    M=np.linalg.lstsq(X,q.reshape(-1,2),rcond=None)[0]
    assert np.max(abs(X@M-q.reshape(-1,2)))<1.e-6
    sample=xy.copy();sample[:,:,1]=14.2+(xy[:,:,1]-poly.bounds[1])/(15.2-poly.bounds[1])
    uv=np.dstack((sample,np.ones(xy.shape[:2])))@M
    new=np.vstack([top,pos]);charts=np.vstack([uv,a.q[sides]])
    assert not any(unsafe(charts))
    return np.r_[level,sides].tolist(),new,charts,dict(upper=level.tolist(),outline=outline,area_m2=poly.area,adjacent=sides.tolist())
def walk(d,out):
    for l in range(3):
        a=asset(d,K,l)
        drop,t,q,r=approach(a)
        b=a.write(out/'edits',drop,t,q,flat(t),sections=[0]*len(t))
        savej(out/'records'/K/('platform%d.json'%l),dict(stations=r,changed=b))
        print(l,b['after'],flush=True)
if __name__=='__main__':walk(*map(P,sys.argv[1:3]))
