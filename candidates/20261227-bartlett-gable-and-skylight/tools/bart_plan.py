"""Bartlett Hall. Dimensions are taken from the independent exported near mesh."""
import numpy as np, shapely as sh
from collections import Counter
from pathlib import Path
from surface import Asset,normal,flat,components
from stpaul_shell import prism,box,link
from rays import Mesh
from guard8 import unsafe
from review import j,save
from anchor_faces import fbx
K='Chicago/BartlettHall'
TOWERS=[(x,y)for x in (-13.8,13.8)for y in (-3.08,5.92)]
def asset(root,l,s=''):
    return Asset(root/'staged',root/'cache',K,j(root/'index.json')[K]['base'],l,s)
def tri(poly,h,up=True):
    a=sh.get_parts(sh.constrained_delaunay_triangles(poly))
    q=sh.get_coordinates(sh.orient_polygons(a,exterior_cw=not up)).reshape(-1,4,2)[:,:3]
    return np.concatenate([q,np.full((len(q),3,1),h)],axis=2)
def panel(a,b,c,d):
    return np.array([a,b,c,d])[[[0,1,2],[0,2,3]]]
def stone(t,frame=False):
    # Project onto the dominant face and remain in the existing atlas tile.
    f=normal(t);d=abs(f).argmax(1)
    ax=(d+1)%3;ay=(d+2)%3
    a=np.arange(len(d))
    q=np.stack([t[a,:,ax]*np.sign(f[a,d])[:,None],t[a,:,ay]],2)
    z=np.ptp(q,1,keepdims=True)
    return np.array([.024,.524]if frame else[.012,.012])+(.202 if frame else .476)*(q-q.min(1,keepdims=True))/z
def inside(q):
    # Inside the solid connector between the two octagonal towers.
    x,y,z=q.reshape(-1,3).T
    return bool(max(abs(x))<13.8079 and min(abs(x))>12.1 and min(y)>-2.6799 and max(y)<5.5199 and max(z)<20.49)
def north(tiled=False):
    # The existing arch (7.0 by 8.7 m) ends at 17.20 m. Its top
    # protruded inside the 16.8 m eave. Continue its backing up from
    # the 31.90 m main wall and turn the eave above the crown.
    arc=[(-1.34,16.8),(-.665,17.07),(0.,17.285),(.665,17.07),(1.34,16.8)]
    opening=sh.Polygon(arc)
    facade=sh.difference(sh.Polygon([(-12.325,16.8),(12.325,16.8),(0.,22.)]),opening)
    soffit=sh.difference(sh.box(-12.325,-29.23,12.325,32.07),sh.box(-1.34,31.9,1.34,32.1))
    front=tri(facade,32.07,False)[:,:,[0,2,1]]
    if tiled:
        pieces=[sh.intersection(facade,sh.box(x,0.,X,30.))for x,X in zip([-12.325,-6.1625,0.,6.1625],[-6.1625,0.,6.1625,12.325])]
        front=np.concatenate([tri(g,32.07,False)[:,:,[0,2,1]]for g in pieces])
    rear=tri(opening,31.9,False)[:,:,[0,2,1]]
    inner=[panel([x,32.07,z],[X,32.07,Z],[X,31.9,Z],[x,31.9,z]) for (x,z),(X,Z) in zip(arc,arc[1:])]
    return np.concatenate([front,rear,*inner,tri(soffit,16.8,False)])
def skylight():
    # Two continuous folded glass faces seated a little below the
    # 43 mm crossbars. Local Y is the ridge. The back is 18 mm below
    # the outside along its normal, with vertical returns at both ends.
    t=[];q=[];slope=5.2/12.325
    for j,sgn in enumerate((-1,1)):
        x,X=sorted([sgn*.018,sgn*1.52]);y,Y=-28.638,31.488
        zb=22.206-.008
        r=np.array([[x,y],[X,y],[X,Y],[x,Y]])
        a=np.c_[r,zb-abs(r[:,0])*slope]
        b=a-[0.,0.,.018*np.hypot(1.,slope)]
        for i,r in enumerate([a,b[::-1]]+[np.array([b[k-1],b[k],a[k],a[k-1]])for k in range(4)]):
            t.append(r[[[0,1,2],[0,2,3]]])
            width=.966 if i<2 or i in [2,4] else .093
            h=.115 if i<2 else .021
            v=.009+.50*j+i*.081+(.064 if i>0 else 0.)
            if i>1:v=.315+.50*j+(i-2)*.046
            u=np.array([[0.,0.],[0.,h],[width,h],[width,0.]])+[.014,v]
            if i>=2:u=u[[0,3,2,1]]
            q.append(u[[[0,1,2],[0,2,3]]])
    return np.concatenate(t),np.concatenate(q)

def coursed(F):
    # Retain the original 6.1625 m pitch and coursing above the arch.
    q=stone(F)
    i=(normal(F)[:,1]>.999)&(F[:,:,1].mean(1)>32.069)
    f=F[i]
    high=6.1625*np.ceil(f[:,:,0].mean(1)/6.1625)
    q[i,:,0]=.004+.378994*(high[:,None]-f[:,:,0])/6.1625
    q[i,:,1]=.004+.319800*(f[:,:,2]-16.8)/5.2
    return q
def stairs(full=True):
    # Full top landing continues to the portal. Keep the original
    # front nosing coordinates, all four heights and the slight splay.
    X=[13.808,15.125,15.405,15.685,15.965]
    Y=[2.8,2.8,2.875,2.95,3.025]
    z=[.60,.48,.36,.24,0.]
    if not full:
        r=[(X[0],0.),(X[-1],0.)]
        for i in range(3,-1,-1):r.extend([(X[i+1],z[i]),(X[i],z[i])])
        w=prism([(h,x)for x,h in r],1,-1.53,4.37)
    else:
        left=np.c_[X,1.42-np.array(Y),np.zeros(5)]
        right=np.c_[X,1.42+np.array(Y),np.zeros(5)]
        pos=lambda i,h: np.array([X[i],1.42-h*Y[i],0.])
        a=[]
        for i in range(4):
            Z=np.array([0.,0.,z[i]]);B=np.array([0.,0.,z[i+1]])
            l=left[i:i+2];r=right[i:i+2]
            a.extend([panel(l[0]+Z,l[1]+Z,r[1]+Z,r[0]+Z),panel(l[1]+B,r[1]+B,r[1]+Z,l[1]+Z),
                      panel(l[0],r[0],r[1],l[1])])
            for s,j in [(l,1),(r,-1)]:
                q=np.array([s[0],s[1],s[1]+B,s[1]+Z,s[0]+Z])
                T=q[[[0,1,2],[0,2,3],[0,3,4]]]if z[i+1]>0 else q[[[0,1,3],[0,3,4]]]
                a.append(T[:,::j])
        Z=np.array([0.,0.,z[0]])
        a.append(panel(right[0],left[0],left[0]+Z,right[0]+Z))
        w=np.concatenate(a)
    w=w[normal(w)[:,0]>-.99999]
    return np.concatenate([w,w[:,::-1]*[-1.,1.,1.]])
