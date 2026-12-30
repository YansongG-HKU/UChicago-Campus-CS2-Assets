"""Common-wall clipping in the mathematical assembly frame."""
from geo import *
import numpy as np
from bk_joinery import raw,K
START=np.array([-4.524375,26.67,0.])
END=np.array([16.906875,29.4084375,0.])
L=np.linalg.norm(END-START)
T=(END-START)/L;N=np.cross([0.,0.,1.],T)
R=np.stack((T,N,[0.,0.,1.]),axis=1)
def half(vertices,axis,boundary,sign):
    out=[]
    if not len(vertices):return out
    for a,b in zip(vertices,vertices[1:]+vertices[:1]):
        x,y=sign*(a[axis]-boundary),sign*(b[axis]-boundary)
        if x>=0.:out.append(a)
        if (x>=0.)!=(y>=0.):out.append(a+(b-a)*x/(x-y))
    return out
def inside(t,mm=.1,z=5.8):
    q=(t-START)@R
    lo,hi=q.min(1),q.max(1)
    tol=mm*.001
    hits=[]
    for idx in np.flatnonzero((lo[:,0]<L-tol)&(hi[:,0]>tol)&(hi[:,1]>tol)&(lo[:,1]<.55)&(lo[:,2]<z)&(hi[:,2]>0.)):
        p=list(q[idx])
        for ax,limit,s in ((0,tol,1),(0,L-tol,-1),(1,tol,1),(1,.55,-1),(2,0.,1),(2,z,-1)):
            p=half(p,ax,limit,s)
        if len(p)<3:continue
        p=np.asarray(p);area=.5*np.linalg.norm(np.cross(p[1:-1]-p[0],p[2:]-p[0]),axis=1).sum()
        if area>1.e-10:hits.append((idx,p,area))
    return hits
def test(d,e):
    for l in range(3):
        for name,m in zip(('native','blender'),(raw(e,K,l),readmesh(e,K,l))):
            hits=inside(m.tri)
            print(name,l,len(hits),sum(i[-1]for i in hits),flush=True)
            if name=='native':
                print([(i,t.min(0).round(6).tolist(),t.max(0).round(6).tolist())for i,t,a in hits[:3]+hits[-3:]])
if __name__=='__main__':test(*map(P,sys.argv[1:]))
