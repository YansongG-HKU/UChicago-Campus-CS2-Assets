"""Add local mapped faces. The basis transform maps tangent samples back to the reference material."""
from free_tile import *
from scipy.spatial.transform import Rotation
from rays import bary
from surface import Asset
def slot(a,tiles,label,faces,params,donor,domain,sizes,transform=None):
    donor=np.array(donor);domain=np.asarray(domain)
    assert len(domain)==len(donor)
    def sampler(u,v,M,w,h):
        p=np.c_[u,v]
        scores=[];samples=[]
        for r in domain:
            q=bary(np.broadcast_to(r,(len(p),3,2)),p)
            scores.append(q.min(1));samples.append(q)
        top=np.argmax(np.column_stack(scores),1)
        W=np.clip(np.array(samples)[top,np.arange(len(top))],0.,1.)
        W/=W.sum(1,keepdims=True)
        N=normal(a.tri[donor])
        assert (N@N[0]).min()>.9999
        R=transform
        if R is None:
            src=N[0];dst=normal(faces[:1])[0]
            z=np.cross(src,dst);d=src@dst
            if d<-.99999:R=np.eye(3)-2.*np.outer(src,src)
            elif np.linalg.norm(z)<1.e-8:R=np.eye(3)
            else:R=Rotation.from_rotvec(z*np.arccos(np.clip(d,-1.,1.))/np.linalg.norm(z)).as_matrix()
        assert np.dot(R@N[0],M[2])>.9999
        return material(a,donor[top],W,M@R)
    return tiles.add(label,faces,params,sizes,sampler)
def uv_rect(x):
    return (x-x.min((0,1)))/np.ptp(x,axis=(0,1))
def ground_caps(a):
    t=a.tri;n=normal(t);z=t[:,:,2]
    bottom=(z.max(1)<-.04994)&(n[:,2]<-.99999)
    lo,hi=bounds(t[bottom])
    assert bottom.sum()==2 and abs(lo[2]+.05)<.00004
    B=t[bottom]
    assert abs(np.cross(B[:,1]-B[:,0],B[:,2]-B[:,0])[:,2]).sum()*.5>=np.prod((hi-lo)[:2])-.004
    sel=(z.max(1)<.000035)&(z.min(1)>-.00065)&(n[:,2]<-.999999)
    assert np.all((t[sel,:,:2]>=lo[:2]-.00002)&(t[sel,:,:2]<=hi[:2]+.00002))
    return np.flatnonzero(sel)
