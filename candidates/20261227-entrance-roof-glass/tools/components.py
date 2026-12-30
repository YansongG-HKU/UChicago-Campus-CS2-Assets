"""Connectivity and datum probes. Welding is virtual and used for measurement only."""
import numpy as np
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
def weld(p,t,eps=1e-5):
    if eps:
        _,i,r=np.unique(np.rint(p.astype('f8')/eps).astype('i8'),axis=0,return_index=True,return_inverse=True)
    else:
        _,i,r=np.unique(p,axis=0,return_index=True,return_inverse=True)
    return p[i],r.ravel()[t]
def components(p,t,eps=1e-5):
    u,a=weld(p,t,eps)
    ix=a.ravel()
    jx=np.roll(a,1,axis=1).ravel()
    count,labels=connected_components(coo_matrix((np.ones(len(ix),'u1'),(ix,jx)),(len(u),len(u))),directed=False)
    m=labels[a[:,0]]
    order=np.argsort(m,kind='stable')
    idx=np.r_[0,np.where(np.diff(m[order]))[0]+1,len(m)]
    return [order[i:j] for i,j in zip(idx,idx[1:])]

def info(p,t,groups):
    r=[]
    for g in groups:
        corners=p[t[g]]
        lo=corners.min((0,1));hi=corners.max((0,1))
        tri=np.cross(corners[:,1]-corners[:,0],corners[:,2]-corners[:,0])
        area=np.linalg.norm(tri,axis=1).sum()/2
        r.append((len(g),float(area),lo,hi,g))
    return r

def topology(p,t,eps=1e-5):
    u,a=weld(p,t,eps)
    st=np.stack([a.ravel(),np.roll(a,-1,axis=1).ravel()],1)
    _,iv,c=np.unique(np.sort(st,axis=1),return_inverse=True,return_counts=True,axis=0)
    orient=np.bincount(iv.ravel(),weights=np.sign(st[:,0]-st[:,1]))
    _,dupes=np.unique(np.sort(a,axis=1),axis=0,return_counts=True)
    return dict(open_edges=int((c==1).sum()),multiple_owners=int((c>2).sum()),
                wrong_pair=int(((c==2)&(orient!=0)).sum()),repeated_triangles=int((dupes-1).sum()),
                collapsed_edges=int((st[:,0]==st[:,1]).sum()))
