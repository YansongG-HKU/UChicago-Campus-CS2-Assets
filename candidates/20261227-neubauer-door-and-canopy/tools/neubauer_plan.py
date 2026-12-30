"""Measured local footprint, west steps, north canopy and returns."""
from blaine_plan import box,prism,sh,polygon,flat,uv,normal,mesh,Asset,Path,fbx,save,j,link
from guard8 import unsafe
from spandrel import voids,uv_arc
from glass_metrics import measure
from scipy.spatial import cKDTree
import numpy as np
from collections import Counter
import sys
K='Chicago/NeubauerCollegium'
Y=[-8.355,5.645]
MAIN=[(-6.5,5.5,-10.855,8.145,13.1),(-8.5,7.5,8.145,15.645,13.6),
    (-8.5,7.5,-18.355,-10.855,14.7),(5.5,8.5,-6.055,.945,13.1)]
PORCH=[(-8.3,-5.5,y-2.,y+2.,9.35)for y in Y]
CROWN=(-4.8,-2.,.645,4.245,17.30)
def asset(root,l,s=''):
    return Asset(root/'staged',root/'cache',K,j(root/'index.json')[K]['base'],l,s)
def plan(steps=True):
    p=[sh.box(x,y,X,H)for x,X,y,H,z in MAIN+PORCH]
    if steps:p.extend([sh.box(-9.85,y-1.325,-8.30,y+1.325)for y in Y])
    return sh.union_all(p,grid_size=.00001).simplify(.000001)
def floor():
    return polygon(plan(),0.,False)
def skin():
    # A 230 mm reveal and 18 mm seat in the delivered wall plane.
    t=[]
    for x,X,y,H,Z in MAIN+PORCH+[CROWN]:
        f=box(x+.248,X-.248,y+.248,H-.248,0. if Z<17. else 13.11,Z,(False,False))
        t.append(f)
    return np.concatenate(t)
def inside(t):
    D=t[:,:,0];Y0=t[:,:,1];z=t[:,:,2]
    if abs(D.mean()-5.27)<.001:
        return Y0.min()>-6.055 and Y0.max()<.945 and z.max()<13.099
    if min(abs(Y0.mean()-8.375),abs(Y0.mean()+11.085))<.001:
        return D.min()>-6.5 and D.max()<5.5 and z.max()<13.099
    return False
def stairs():
    step=[(-9.85,0.),(-8.3,0.),(-8.3,.42),(-9.21,.42),(-9.21,.315),(-9.53,.315),(-9.53,.21),(-9.85,.21)]
    r=[]
    for y in Y:
        # axis 1 expects a (z,x) profile. Use a swapped profile.
        v=prism([p[::-1]for p in step],1,y-1.325,y+1.325)
        n=normal(v);r.append(v[(n[:,0]<.99)&(n[:,2]>-.99)])
    return np.concatenate(r)
def posts():
    t=[]
    for y in Y:
        for s in [-1.,1.]:
            a=y+s*1.306
            for x,h in [(-9.74,.21),(-8.78,.42)]:
                top=.65+(x+9.8)*.45/1.1
                t.append(box(x-.023,x+.023,a-.018,a+.018,h-.002,top+.006))
    return np.concatenate(t)
def rosettes():
    t=[]
    for x,s in [(-8.55,-1.),(7.55,1.)]:
        a,b=sorted([x-.004*s,x+.089*s])
        for y,z in [(11.895,15.35),(-14.605,16.65)]:
            for sign in [-1.,1.]:
                H=y+sign*.423
                t.append(box(a,b,H-.024,H+.024,z-.043,z+.043))
    return np.concatenate(t)
def jamb():
    t=[]
    for y in Y:
        for d in [-1.,1.]:
            h=y+d*1.173
            t.append(box(-8.561,-8.296,h-.055,h+.055,.62,3.21))
        t.append(box(-8.417,-8.285,y-.968,y+.968,.535,.654))
        t.append(box(-8.402,-8.361,y-.034,y+.034,1.22,4.16))
    return np.concatenate(t)
