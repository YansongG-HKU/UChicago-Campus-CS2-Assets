from b_posts import *
from building_parts import planar,oriented
import shapely as sh
def pyramid(t,a,outside,active=(1,7,18,21)):
    # Fold the exposed portion of the 50 mm high stone plinth into a bevel.
    # Keep each edge on grade unless paired with a vertical return.
    z=.04996
    foot=sh.get_coordinates(sh.orient_polygons(outside))[:-1]
    assert len(foot)==24 and np.allclose(foot[0],[-45.72,-23.2608])
    # Retriangulate the same 24-vertex footprint. A constrained search
    # minimizes the number of risers with at least one lifted corner per face.
    fans=[(1,2,3),(1,3,4),(5,6,7),(7,8,9),(7,9,10),(7,10,11),
          (7,11,12),(7,12,13),(7,13,14),(7,14,15),(5,7,15),
          (16,17,18),(15,16,18),(5,15,18),(4,5,18),(18,19,20),
          (4,18,20),(1,4,20),(20,21,22),(1,20,22),(1,22,23),(0,1,23)]
    pl=planar(foot[np.array(fans)],0.,2,1)
    assert (sh.union_all(sh.polygons(pl[:,:,:2]))^outside).area<.00001
    high=foot[list(active)]
    pl[np.min(np.linalg.norm(pl[:,:,None,:2]-high,axis=3),axis=2)<.00001,2]=z
    pieces=[pl];rim=sh.orient_polygons(outside).boundary-a.boundary
    for c in sh.get_parts(rim):
        pts=sh.get_coordinates(c)
        for x,y in zip(pts,pts[1:]):
            def top(v):
                for p,q in zip(foot,np.roll(foot,-1,axis=0)):
                    v1,v2=np.linalg.norm(v-p),np.linalg.norm(v-q)
                    if abs(v1+v2-np.linalg.norm(p-q))<.00001:
                        zp=z if np.min(np.linalg.norm(high-p,axis=1))<.0001 else 0.
                        zq=z if np.min(np.linalg.norm(high-q,axis=1))<.0001 else 0.
                        return np.r_[v,(zp*v2+zq*v1)/(v1+v2)]
                raise ValueError(v)
            u,v=top(x),top(y)
            if v[2]>0:pieces.append(np.array([[np.r_[x,0.],np.r_[y,0.],v]]))
            if u[2]>0:pieces.append(np.array([[np.r_[x,0.],v,u]]))
    assert sum(map(len,pieces))==26 and not (pl[:,:,2]==0.).all(1).any()
    return np.vstack(pieces)
def cheeks(t):
    inner=t[390:402].copy()
    # The actual near and middle frame projects 55 mm below the masonry.
    inner[abs(inner[:,:,2]-4.105)<1.e-5,2]=4.05
    for y,dy in [(13.1592,.055),(19.7592,-.055)]:
        inner[abs(inner[:,:,1]-y)<.00001,1]+=dy
    west=[inner]
    # Close only the exposed 620 mm below the soffit, using the 110 mm
    # thickness of the original near jamb. Do not thicken into a lit pane.
    for lo,hi,n in [(13.1042,13.2142,-1),(19.7042,19.8142,1)]:
        z=box([-45.72,lo,1.53],[-44.87,hi,2.15])
        w=normal(z)
        west.append(z[(w[:,0]<-.99)|(w[:,1]*n>.99)])
    # Close the jamb returns up to the lowest stone soffit.
    for a,b in [(-11.2608,13.1042),(19.8142,28.4592)]:
        r=np.array([[-45.72,a],[-45.72,b],[-44.87,b],[-44.87,a]])
        west.append(planar(r[[[0,1,2],[0,2,3]]],2.15,2,-1))
    q=np.array([[-45.72,28.4592,2.15],[-44.87,28.4592,2.15],[-44.87,28.4592,5.6],[-45.72,28.4592,5.6]])
    west.append(q[[[0,2,1],[0,3,2]]])
    return np.vstack(west)
def crest():
    # Folded rail. Align the highest corners with the near diagonal
    # where it returns to the top of the glass. The inner edge enters the glazing.
    v=np.array([[-1.,-1.],[1.,-1.],[1.,1.],[-1.,1.]])
    def square(w,z):return np.c_[v*w+[0,16.4592],np.full(4,z)]
    a=square(14.7004,25.2534);b=square(14.60652,25.39188);c=square(14.5644,25.2534)
    rows=[(a,b),(b,c)]
    strip=[]
    for u,v in rows:
        for i in range(4):
            j=(i+1)%4
            strip.extend([[u[i],u[j],v[j]],[v[j],v[i],u[i]]])
    return np.array(strip)
