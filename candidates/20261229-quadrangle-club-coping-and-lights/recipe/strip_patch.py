"""Transfer a measured rectangular strip of disjoint donors into guarded free atlas space.
Keep tangent handedness and clockwise/counterclockwise orientation under 90 degree rotations.
"""
from free_tile import *
from building_parts import soup
from scipy.spatial import cKDTree
class Fitted(Spare):
    def fit(self,sizes):
        # Prefer texel density over orientation.
        choices=[s for k in sizes for s in (k,k[::-1])]
        where=self.find(choices)
        self.slot=where
        return where[2:] not in sizes
    def find(self,choices):
        if not hasattr(self,'slot'):return super().find(choices)
        r=self.slot;del self.slot
        return r
    def patch(self,label,t,sizes,source,ids,axis=None,direction=None,offset=.08,cut=False,depth=.2,mapper=None):
        n=normal(t)[0]
        assert np.min(normal(t)@n)>.99999
        if axis is None:axis=np.eye(3)[np.ptp(t.reshape(-1,3),axis=0).argmax()]
        x=axis-n*(n@axis);x/=np.linalg.norm(x)
        y=np.cross(n,x);proj=np.array([x,y])
        uv=t@proj.T;lo=uv.reshape(-1,2).min(0);dims=np.ptp(uv.reshape(-1,2),axis=0)
        orig=lo@proj+n*(t[0,0]@n)
        uv=(uv-lo)/dims
        rotate=self.fit(sizes)
        if rotate:uv=np.stack([1.-uv[:,:,1],uv[:,:,0]],axis=2)
        ids=np.asarray(ids,dtype=int)
        mesh=soup(source.tri[ids])
        if direction is None:direction=n
        record={}
        def bake(u,v,M,w,h):
            if rotate:u,v=v,1.-u
            local=np.clip(np.c_[u,v]*dims,.001,dims-.001)
            p=orig+local@proj
            if mapper is not None:p=mapper(p)
            i,z,b=mesh.cast(p+offset*direction,np.broadcast_to(-direction,p.shape))
            ok=(i>=0)&(z<=offset+depth)
            remap=np.arange(len(p))
            assert ok.any(),label
            remap[~ok]=remap[ok][cKDTree(local[ok]).query(local[~ok])[1]]
            data=material(source,ids[i[remap]],b[remap],M)
            if cut:
                c=data['BaseColor']
                if c.shape[1]==3:c=data['BaseColor']=np.c_[c,np.full(len(c),255,'u1')]
                assert c.shape[-1]==4 and c[ok,3].min()==255,(label,c[ok,3].min())
                c[:,3]=ok.astype('u1')*255
            record.update(donors=ids.tolist(),holes=cut,transfer_hits=int(ok.sum()),padded_samples=len(p),
                     span_m=dims.round(6).tolist(),max_depth_m=float(np.abs(offset-z[ok]).max()))
            return data
        q=self.add(label,t,uv,[],bake)
        self.entries[-1][0].update(record)
        return q

def quad(points,n):
    t=np.array(points,float)[[[0,1,2],[2,3,0]]]
    if normal(t)[0]@n<0:t=t[:,::-1]
    assert np.min(normal(t)@n)>.99999
    return t
def rectangle(points,n):
    p=points.reshape(-1,3)
    i=int(abs(n).argmax());x=(i+1)%3;y=(i+2)%3
    r=np.tile(p.min(0),(4,1));r[:,i]=p[:,i].mean()
    assert np.ptp(p[:,i])<.00003
    r[[1,2],x]=p[:,x].max()
    r[[2,3],y]=p[:,y].max()
    return quad(r,n)
