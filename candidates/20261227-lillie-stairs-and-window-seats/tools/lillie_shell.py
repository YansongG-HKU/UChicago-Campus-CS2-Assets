"""Lillie House in the local source frame, derived from the 7500 FBX sections.
The 1.15 vertical factor is already present. No georeferencing or rescaling.
"""
from morningside_shell import *
import shapely as sh
from collections import defaultdict
K='Chicago/LillieHouse'
def sheet(poly,axis,c,sign=1):
    d=[]
    for t in sh.get_parts(sh.constrained_delaunay_triangles(poly)):
        p=sh.get_coordinates(sh.orient_polygons(t))[:3]
        d.append(np.roll(np.c_[p,np.full(3,c)],axis-2,axis=1))
    return np.ascontiguousarray(np.asarray(d)[:,::sign])
def door():
    # Front wall in the z,x plane. Keep the inset upper pane in its supplied frame.
    boundary=[(0,-8.305),(8.165,-8.305),(8.165,-5.695),(0,-5.695)]
    pane=[(5.405,-7.75),(7.59,-7.75),(7.59,-6.25),(5.405,-6.25)]
    arch=[(1.8975,-7.95),(1.8975,-6.05)]
    for theta in np.linspace(0,np.pi,8):
        arch.append((4.4976+.6774*np.sin(theta),-7+.95*np.cos(theta)))
    holes=[pane,arch]
    b=prism(boundary,1,8.345,9.125,(True,False))
    ret=[b,sheet(sh.Polygon(boundary,holes),1,9.125)]
    for sub in holes:
        old=prism(sub,1,8.929,9.125,(False,False))
        ret.append(old[:,::-1])
        ret.append(sheet(sh.Polygon(sub),1,8.929))
    return np.concatenate(ret)
def stair(rail):
    y=9.515 if rail else 9.65
    z=2.09875+(.437 if rail else 0)
    start=9.235 if rail else 9.1
    out=[(start,0) if rail else (start,1.69625)]
    for k in range(9):
        t=z-.20125*k
        out.extend([((start if k==0 else y+.25*(k-1)),t),(y+.25*k,t)])
    out.append((y+2.,0))
    if not rail:out.append((11.1,0))
    return out
def model():
    parts=defaultdict(list)
    def add(name,*t):
        parts[name].extend(t)
    # Transverse cut through the two higher flanks. A separate solid
    # porch stops at the original south wall.
    wall=[(0,-10),(12.08075,-10),(12.08075,-4),(10.81,-4),(10.81,4),(12.08075,4),(12.08075,10),(0,10)]
    add('wall',prism(wall,1,-6.625,8.375),box(1,9,-9.125,-6.617,.001,7.59575))
    add('slope',prism([(-6.75,10.807),(.875,14.95),(8.5,10.807)],0,-4.125,4.125))
    add('crest',prism([(.765,15.0075),(.875,14.881),(.985,15.0075),(.875,15.134)],0,-4.121,4.121))
    for s in [-1,1]:
        def reflect(p):
            return p[:,::s,:]*[s,1,1]
        upper=[(3.94,-6.715),(10.09,-6.715),(10.09,8.465),(3.94,8.465),
               (3.94,8.085),(9.71,8.085),(9.71,-6.335),(3.94,-6.335)]
        add('crest',reflect(prism(upper,2,11.958,12.765)))
        for y in [-6.55,7.05]:
            foot=footprint_ring([(9.7,y),(10.3,y),(10.3,y+1.25),(9.7,y+1.25)],11.956)
            head=footprint_ring([(9.64,y-.07),(10.36,y-.07),(10.36,y+1.32),(9.64,y+1.32)],14.5935)
            add('stack',reflect(np.concatenate([link(foot,head),fill_ring(foot,False),fill_ring(head)])))
        add('stack',reflect(box(9.75,10.25,6.225,7.225,11.953,14.03)))
    upper=[(.91,-6.616),(.91,-9.215),(9.09,-9.215),(9.09,-6.616),
           (8.71,-6.616),(8.71,-8.835),(1.29,-8.835),(1.29,-6.616)]
    add('crest',prism(upper,2,7.473,8.28))
    add('door',door())
    add('frame',box(-8.30,-5.70,9.111,9.33,5.24975,5.44525),
        box(-8.302,-5.698,8.285,9.33,8.127,8.26275))
    add('stairs',prism(stair(False),0,-8.15,-5.85),box(-8.3,-5.7,8.925,9.725,1.5525,1.8935))
    for x in [-8.3,-5.7]:
        q=stair(True)
        # Keep the upper and lower stone flat. Between them the stepped
        # side cheeks are sampled at the existing nosings.
        add('side',prism([q[0],q[1],(9.40,q[2][1]),(11.4,q[-2][1]),q[-2],q[-1]],0,x-.15,x+.15))
    for level in range(3):
        z=3.565*(level+1)
        add('landing',box(9.997,11.55,-1.625,1.375,z-.07475,z+.07475))
        if level<2:
            # A flat-sided incline runs under the original tread centres
            # and meets the upper landing underside.
            add('flight',prism([(-1.635,z-.171),(-1.635,z+.009),
                      (1.385,z+3.519),(1.385,z+3.339)],0,10.55,11.65))
    return {k:np.concatenate(v)for k,v in parts.items()}
if __name__=='__main__':record(Path(sys.argv[1]),K,Path(sys.argv[2]),model(),2)
