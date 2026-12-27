"""Cobb Lecture Hall. Geometry is defined in local metres in the delivered FBX frame."""
from blaine_plan import box,prism,sh,polygon,flat,uv,normal,mesh,Asset,Path,fbx,save,j,link
from guard8 import unsafe
from glass_metrics import measure
from scipy.spatial import cKDTree
import numpy as np
from collections import Counter,defaultdict
import sys
K='Chicago/CobbLectureHall'
def asset(root,l,s=''):
    return Asset(root/'staged',root/'cache',K,j(root/'index.json')[K]['base'],l,s)
def rim(x,y,r,N=12,tilt=0.):
    a=np.arange(N)*(np.pi*2/N)+tilt
    return np.c_[x+np.cos(a)*r,y+np.sin(a)*r]
TOWERS=[(x,y)for x in [-14.65,14.65]for y in [-28.6,-12.4,12.4,28.6]]
def towerwalls(ends=(True,True)):
    # A light cuts across a corner of the original octagon. Keep the
    # 8 faces and seat the flat face 18 mm behind the existing glazing.
    r=1.3555/np.cos(np.pi/8)
    return np.concatenate([prism(rim(x,y,r,8,np.pi/8),2,6.,24.3,ends)for x,y in TOWERS])
def yard(n=12):
    v=[sh.box(-15.,-30.,15.,-11.),sh.box(-15.,11.,15.,30.),sh.box(-11.,-11.,11.,11.),
        sh.box(-15.,-5.,15.,5.)]
    v.extend(sh.Polygon(rim(15.,y,.79,n))for y in [-5.,5.])
    return sh.union_all(v,grid_size=.000001).simplify(.000001)
def run(i):
    return [15.,15.72,16.04,16.36][i],16.8+.32*i,3.15+.15*i,.6-.12*i
def slab(i):
    x,X,a,h=run(i)
    return sh.box(x,-a,X,a)
def plinth(n=12):
    return polygon(sh.union_all([yard(n)]+[slab(i)for i in range(4)],grid_size=.000001).simplify(.000001),0.,False)
def stairs():
    # Build the actual four sections, including the 150 mm changes in
    # width. Keep the overlap under the tread solid, never in the skin.
    t=[]
    for i in range(4):
        x,X,a,h=run(i);k=run(i+1)[3] if i<3 else 0.
        footprint=sh.union_all([slab(j)for j in range(i+1)]).simplify(.000001)
        tread=slab(i) if not i else slab(i).difference(slab(i-1))
        t.append(polygon(tread,h))
        v=prism(list(footprint.exterior.coords)[:-1],2,k,h,(False,False))
        t.append(v[v[:,:,0].max(1)>15.00001])
    return np.concatenate(t)
def threshold():
    # Shallow stone sill to the bottom of both existing portal pieces.
    q=box(14.996,15.232,-2.11,2.11,.596,.655,(False,True))
    return q[normal(q)[:,0]>-.99]
def band():
    return np.concatenate([box(14.99,15.31,y-1.4375,y+1.4375,1.11,1.29)for y in [-3.6225,3.6225]])
def lining():
    v=[]
    for y in [-20.5,20.5]:
        q=box(-14.817,14.817,y-9.292,y+9.292,.03,17.5,(False,False))
        v.append(q)
    return np.concatenate(v)
def remove_cards(m,w):
    # Account separately for the fan of the great east window. Its
    # backing still has an extra triangle after earlier retessellation.
    B=len(m.t)-520
    d,r=cKDTree(m.tri[B:].mean(1)).query(w.tri.mean(1))
    assert np.max(abs(m.tri[B+r].mean(1)-w.tri.mean(1)))<.01806
    ids=np.setdiff1d(np.arange(520),r)
    assert len(ids)==1 and abs(m.tri[B+ids,:,0].mean()-15.112)<.0001
    return B
