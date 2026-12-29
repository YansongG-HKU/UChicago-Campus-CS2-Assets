"""Close the backs of freestanding inset panels on the measured support.
Join existing stone ribs using their rear arrises. Preserve the front apex and the section width.
"""
import numpy as np
def wire(tri):
    # Take the slot outline by cancelling oppositely directed pairs.
    x=np.column_stack([tri.ravel(),np.roll(tri,-1,axis=1).ravel()])
    _,i,n=np.unique(np.sort(x,1),axis=0,return_index=True,return_counts=True)
    assert n.max()<=2
    return x[i[n==1]]
def faces_from(q):
    return np.asarray(q)[[[0,1,2],[0,2,3]]]
