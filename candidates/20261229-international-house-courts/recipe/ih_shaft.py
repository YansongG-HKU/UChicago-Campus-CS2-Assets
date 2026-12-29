"""Retain the actual sill footprint, complete front edge to its first ledge and last buttress profile."""
from ih_form2 import *
def upright(n,key):
    entry=key in SOUTH
    rear=key in NORTH[:2]
    b=n.tri[n.group(key)].round(3)
    pillar=n.tri[n.group(key+(24 if entry else 48))].round(3)
    cope=n.tri[n.group(key+(30 if entry else 66))].round(3)
    foot=np.unique(b.reshape(-1,3),axis=0)
    wall=-21.5 if entry else 9.5 if rear else 21.5
    direction=1. if key in NORTH[4:6]else -1.
    assert abs((foot[:,1]-wall)*direction).max()==1.
    if rear:
        # Keep the base clear of the occupied central wing.
        if key==NORTH[0]:foot[:,0]=np.minimum(foot[:,0],-10.)
        else:foot[:,0]=np.maximum(foot[:,0],0.)
    low=foot[foot[:,2]==0.]
    front=foot[(foot[:,2]==4.)&(foot[:,1]!=wall)]
    last=np.unique(pillar.reshape(-1,3),axis=0)
    last=last[last[:,2]==last[:,2].max()].copy()
    last[:,2]=cope[:,:,2].max()
    # Inset the buried rear edge just inside the wall, leaving the ground unaltered.
    last[last[:,1]==wall,1]-=.027*direction
    assert len(low)==4 and len(front)==2 and len(last)==4
    return extract(hull(np.vstack([low,front,last])))
def parts(n):
    pieces=[extract(mass())]
    for key in NORTH[:2]+NORTH[4:6]+SOUTH:
        pieces.append(upright(n,key))
    return pieces
