"""Seat the aisle roof on its masonry and the tower cap on its existing ledge."""
from base_footprint import *
from rock_mounts import wire,faces_from
from support_scan import clusters
from building_parts import box,oriented
def group_at(a,r):
    pick=[]
    for ids in a.groups.values():
        if not r[0]<=len(ids)<=r[1]:continue
        q=np.r_[*bounds(a.tri[ids])]
        if max(abs(q-np.array(r[2:])))<.002:pick.append(ids)
    item,=pick
    return item
def run(d,l,out):
    a=asset(d,B,l)
    aisle=group_at(a,[8,8,3.8511,-29.5018,5.8276,7.076,14.5248,7.3769])
    roof=group_at(a,[6,6,4.0848,13.0555,61.3543,13.0584,23.8898,62.2340])
    ledge=group_at(a,[32,32,3.7810,12.7757,60.0349,13.3622,24.1696,60.2348])
    old=a.tri[aisle]
    lo,hi=bounds(old);corner,top=bounds(a.tri[ledge])
    # Locate existing stations from raw coordinates. Verify all selected
    # faces at these stations before extending a trim, including hidden sides.
    def at(axis,value):
        r=a.p[abs(a.p[:,axis]-value)<.00004,axis]
        assert len(r)and np.ptp(r)<.000012,value
        return float(np.median(r))
    rear=at(0,3.80441);side=at(0,6.98254);low=at(2,5.627645)
    y=at(1,-29.55177);Y=hi[1]
    T=old.copy()
    slope=(hi[2]-lo[2])/(hi[0]-lo[0])
    outer=abs(T[:,:,0]-hi[0])<.001
    close=rear-.00008
    z0=hi[2]+(lo[0]-close)*slope
    # Continue the roof pitch over the 46.7 mm reveal, then meet
    # the south return across a 50 mm offset at the end.
    T[~outer,0]=close
    T[~outer,2]=z0
    T[abs(T[:,:,1]-lo[1])<.001,1]=y
    assert (normal(T)*normal(old)).sum(1).min()>.99999
    r=hi[0];z=lo[2]
    reach=[]
    station=[y,*np.unique(T[:,:,1])[(np.unique(T[:,:,1])>y+.0001)&(np.unique(T[:,:,1])<Y-.0001)],Y]
    c=np.array([(r+rear)*.5,(y+Y)*.5,(z+low)*.5])
    for u,v in zip(station,station[1:]):
        reach.extend(faces_from([[r,u,z],[r,u,low],[r,v,low],[r,v,z]]))
        reach.extend(faces_from([[r,u,low],[side,u,low],[side,v,low],[r,v,low]]))
    for u in (y,Y):
        reach.extend(faces_from([[close,u,low],[r,u,low],[r,u,z],[close,u,z0]]))
    reach=oriented(reach,c)
    # Close the vertical slot above the tower slab using its measured
    # perimeter. No change to the height, ridge or pitch of the metal roof.
    rim=wire(a.t[roof])
    assert len(rim)==4
    wall=[]
    for i,j in rim:
        P0,P1=a.p[[i,j]]
        assert abs(P0[2]-61.35432)<.0001 and abs(P1[2]-61.35432)<.0001
        q=P0.copy();p=P1.copy();p[2]=q[2]=top[2]-.00008
        wall.extend(faces_from([P1,P0,q,p]))
    wall=np.asarray(wall)
    assert ((wall.mean(1)-(top+corner)*.5)*normal(wall)).sum(1).min()>4.
    # The previous thin plate finished 9 to 10 mm short of the
    # measured parapet inside lines. Keep its top level and marry
    # the hidden bottom to the structural walls at 59.5051 m.
    x0=at(0,3.771694);x1=at(0,13.371518);y0=at(1,12.76570);y1=at(1,24.17963);base=at(2,59.50510)
    assert max(abs(corner[0]-x0),abs(corner[1]-y0),abs(top[0]-x1),abs(top[1]-y1))<.011
    sleeve=box([x0,y0,base],[x1,y1,top[2]])
    # Suppress the concealed slab bottom since the measured tower
    # directly below has an uninterrupted cap in that rectangle.
    slab=sleeve[normal(sleeve)[:,2]>-.999]
    cover=a.tri[(abs(a.tri[:,:,2]-base).max(1)<.00002)&(normal(a.tri)[:,2]>.999)]
    poly=sh.box(x0,y0,x1,y1)
    assert sh.covers(sh.union_all(sh.polygons(cover[:,:,:2])).buffer(.00001),poly)
    xyz=np.vstack([T,reach,wall,slab])
    Q=np.array([[[.006,.506],[.244,.506],[.244,.744]],[[.006,.506],[.244,.744],[.006,.744]]])
    uv=np.vstack([a.q[aisle],Q[np.arange(len(xyz)-len(T))%2]])
    stamp=a.write(out/'edits',np.r_[aisle,ledge],xyz,uv,flat(xyz),eps=1.e-8)
    savej(out/'records'/('eaves'+str(l)+'.json'),dict(aisle_rear_m=lo[0]-rear,aisle_end_m=lo[1]-y,
        soffit_z=low,outer_eave_z=z,tower_rim=top[2],min_rear=z0,parapet_x=[x0,x1],parapet_y=[y0,y1],export=stamp))
    print(l,'eave',len(xyz),stamp['after'],flush=True)
if __name__=='__main__':
 for l in (1,0):run(P(sys.argv[1]),l,P(sys.argv[2]))
