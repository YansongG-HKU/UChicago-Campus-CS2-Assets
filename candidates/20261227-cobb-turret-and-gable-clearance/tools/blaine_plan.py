"""Measured U-plan and grade sections in local FBX metres."""
from pathlib import Path
import numpy as np, shapely as sh
from collections import Counter,defaultdict
from stpaul_shell import box,prism,link
from rays import Mesh,unit
from surface import Asset,normal,flat,components
from guard8 import unsafe
from anchor_faces import fbx
from review import j,save
K='Chicago/BlaineHall'
SOUTH=-18.625
def asset(root,l,s=''):
    return Asset(root/'staged',root/'cache',K,j(root/'index.json')[K]['base'],l,s)
def footprint():
    return sh.union_all([sh.box(-40.,-18.625,-30.,19.375),sh.box(30.,-18.625,40.,19.375),
        sh.box(-7.5,-18.625,7.5,-4.625),sh.box(-30.,-16.625,30.,-6.625)])
def mesh(t):
    return Mesh(t.reshape(-1,3),np.arange(t.size//3).reshape(-1,3))
def skin(d=.248):
    # The 23 cm masonry reveals end at the glazing. A common inner
    # wall follows the measured outline at the old 18 mm stand-off.
    p=footprint().buffer(-d,join_style=2)
    t=prism(np.array(p.exterior.coords)[:-1],2,0.,16.5,(False,False))
    assert len(t)==40
    # Retain the inside corner of the east return. Three openings
    # continue across the end plane. Back them without shortening them.
    v=box(30.248,30.32,-7.635,-6.873,.98,14.55)
    return np.concatenate([t,v[normal(v)[:,0]<-.99]])
def tower(t):
    x,y,z=t.mean((0,1))
    return abs(abs(x)-7.35)<1.85 and y< -15.9 and z<15.9 and len(t)==8
def interior(t):
    # Full containment includes the corner edges, not just the centres.
    x,y,z=t.reshape(-1,3).T
    if max(z)>16.499 or min(abs(x))<29.999 or min(y)<-16.626 or max(y)>-6.624:return False
    outline=footprint().buffer(-.248,join_style=2)
    if min(abs(x))>30.229 and max(abs(x))<30.231 and min(y)>-16.6251 and max(y)<-6.6249:return True
    return bool(sh.contains_xy(outline,x,y).all())
def polygon(p,h,up=True):
    a=sh.get_parts(sh.constrained_delaunay_triangles(p))
    q=sh.get_coordinates(sh.orient_polygons(a,exterior_cw=not up)).reshape(-1,4,2)[:,:3]
    return np.concatenate((q,np.full((len(q),3,1),h)),2)
def foundation():
    # Joint underside of the landing, both octagonal shafts and the
    # twenty perimeter walls. No coplanar bottoms under the towers.
    a=np.arange(8)*np.pi/4.
    p=[sh.Polygon(np.c_[s*7.35+1.65*np.cos(a),-17.725+1.65*np.sin(a)]) for s in [-1.,1.]]
    q=sh.union_all(p+[footprint(),sh.box(-7.5,-22.485,7.5,-18.625)]).simplify(.000001)
    assert q.is_valid and 1484.06<q.area<1484.07
    return polygon(q,0.,False)
def stairs():
    p=[(-22.485,0.),(-18.625,0.),(-18.625,.84)]
    for i in range(6,-1,-1):
        a=-22.485+i*.36;H=.21+i*.105
        p.append((a,H))
        if i:p.append((a,H-.105))
    v=prism(p,0,-7.5,7.5)
    return v[(normal(v)[:,1]<.9999)&(normal(v)[:,2]>-.9999)]

def uv(t,trim=True):
    d=normal(t);i=np.arange(len(t))
    z=abs(d).argmax(1)
    P=np.stack([t[i,:,(z+1)%3]*np.sign(d[i,z])[:,None],t[i,:,(z+2)%3]],axis=2)
    return np.array([.012,.512] if trim else[.012,.012])+(.227 if trim else .475)*(P-P.min(1,keepdims=True))/np.ptp(P,1,keepdims=True)
def vertical(p):
    # Given one of the four-faced inserts, establish the outer
    # plane from its signed radius instead of using polygon order.
    C=np.array([7.35*np.sign(p[:,:,0].mean()),-17.725,0.])
    F=normal(p);d=np.sum(F*(p.mean(1)-C),axis=1)
    n=F[np.argmax(d)]
    assert np.sum(d>1.55)==2 and np.sum(d< -1.49)==2
    return C,n,np.cross([0.,0.,1.],n),d
