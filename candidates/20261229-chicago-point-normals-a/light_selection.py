from scene_deltas import *
from scipy import ndimage as ndi
def marks(p,q):
    a=rgb(p);b=rgb(q);xy=np.max(abs(a-b),2)
    def patch(k):
        lab,n=ndi.label(k,structure=np.ones((3,3)))
        if not n:return 0
        return int(np.bincount(lab.ravel())[1:].max())
    sig=(b-a).mean(2)
    lift=patch((sig>22)&(xy>28))
    loss=patch((-sig>22)&(xy>28))
    mask=xy>20
    score=patch(ndi.binary_opening(mask,structure=np.ones((2,2))))
    return [lift,loss,score]
