from social_panes import *
from visibility_street import exposure
def lip(a):
    t=a.tri
    mask=(abs(t[:,:,2]-21.90)<.00005).all(1)&(t[:,:,0].max(1)<-24.97)&(normal(t)[:,2]>.999)&(np.ptp(t[:,:,1],axis=1)>15.)
    ix=np.flatnonzero(mask)
    print([(int(i),desc(t[i]))for i in ix],flush=True)
    assert len(ix)==2
    return ix
