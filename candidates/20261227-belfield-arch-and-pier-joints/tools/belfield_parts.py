from blaine_plan import mesh,uv,polygon,sh,normal,flat,fbx,Asset,Path,j,save,box,prism,link
import numpy as np
from collections import Counter
from scipy.spatial import cKDTree
from guard8 import unsafe
from glass_metrics import measure
from spandrel import voids,uv_arc
import sys
K='Chicago/BelfieldHall'
def asset(root,l,s=''):
    return Asset(root/'staged',root/'cache',K,j(root/'index.json')[K]['base'],l,s)
def bases():
    wall=[sh.box(29.7,-10.5,40.3,10.5),sh.box(28.,-9.15,30.,-4.45)]
    for s in [-1.,1.]:
        for y in [-10.,-5.,0.,5.,10.]:
            if y==-5. and s<0:continue
            x=35.+s*5.4
            wall.append(sh.box(x-.14,y-.2,x+.14,y+.2))
    p=sh.union_all(wall,grid_size=.0001).simplify(.0001)
    assert abs(p.area-231.454)<.0001
    e=polygon(p,0.,False)
    return np.concatenate([e,e[:,::-1]*[-1.,1.,1.]])
def skin():
    t=[]
    for s in [-1.,1.]:
        r=box(s*35.-5.064,s*35.+5.064,-10.264,10.264,0.,13.59,(False,False))
        t.append(r)
    return np.concatenate(t)
def upper():
    # Two returns on each of the four high gable surrounds.
    walls=[]
    for x in [-35.,35.]:
        for y in [-1.,1.]:
            for h in [-2.02,2.02]:
                walls.append(box(x+h-.058,x+h+.058,min(10.594*y,10.828*y),max(10.594*y,10.828*y),14.54,16.93))
    return np.concatenate(walls)
def dormers():
    t=[]
    for s in [-1,1]:
        for d in [-1,1]:
            x=s*35.+d*5.625
            a,b=sorted([x-d*.006,x+d*.174])
            for cy in [-4.5,4.5]:
                for y in [-.912,.912]:
                    q=cy+y
                    t.append(box(a,b,q-.026,q+.026,13.561,14.51))
    return np.concatenate(t)
def lights():
    t=[]
    for x in [-35.,35.]:
        for y in [-10.881,10.881]:
            for d in [-1.,1.]:
                a,b=sorted([x+d*.054,x+d*.121])
                t.append(box(a,b,y-.02,y+.02,16.447,16.476))
    return np.concatenate(t)
def uv_validate(m):
    return int(unsafe(m).sum())
def force_sha(root,l,out):
    W=asset(root,l,'_Win');prev=asset(root,2,'_Win')
    # The distant version already excludes the two bays behind the
    # inner piers. Keep its exact room assignments, including order.
    s=(abs(abs(W.tri[:,:,0].mean(1))-29.93)<.001)&(W.tri[:,:,1].mean(1)<-4.45)
    assert s.sum()==38 and np.array_equal(W.q[~s],prev.q)
    assert np.all(W.tri[s,:,1]>-9.15) and np.all(W.tri[s,:,1]<-4.45)
    rec=W.write(out/'edits',np.where(s)[0],[],[],[])
    return dict(window=rec,hidden=int(s.sum()),preserved_room_count=len(prev.t))
