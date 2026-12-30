"""Metric sections for authoring low-detail exterior shells from the actual exported parts."""
import numpy as np
from mesh_choice import subset,combine,prepare,components,topology
from loft import footprint_ring,fill_ring,panel
from surface import normal
def tris(items):
    pts=np.concatenate(items).reshape(-1,3)
    return prepare(pts,np.arange(len(pts)).reshape(-1,3))
def panels(a,b):
    assert len(a)==len(b)
    x=np.stack([a,np.roll(a,-1,axis=0),np.roll(b,-1,axis=0),b],1)
    return x[:,[[0,1,2],[0,2,3]]].reshape(-1,3,3)
def solid(rings,caps=(True,True)):
    d=[panels(a,b) for a,b in zip(rings,rings[1:])]
    if caps[0]:d.append(fill_ring(rings[0],False))
    if caps[1]:d.append(fill_ring(rings[-1]))
    return tris(d)
def prism(xy,z,h):
    return solid([footprint_ring(xy,z),footprint_ring(xy,h)])
def box(lo,hi):
    a,b,c=lo;e,f,g=hi
    return prism([[a,b],[e,b],[e,f],[a,f]],c,g)
def ring(c,r,h,n,phase=0):
    a=2*np.pi*np.arange(n)/n+phase
    return footprint_ring(np.array(c)+np.array(r)*np.stack([np.cos(a),np.sin(a)],1),h)
def drum(rings,origin,cap=(True,True)):
    # Join adjacent angular samples at each projected edge midpoint.
    parts=[]
    for a,b in zip(rings,rings[1:]):
        if len(b)==1:
            parts.append(np.stack((a,np.roll(a,-1,axis=0),np.tile(b,(len(a),1))),1));continue
        def order(x):
            d=x[:,:2]-origin
            q=np.mod(np.arctan2(d[:,1],d[:,0])+1e-8,2*np.pi)
            i=np.argsort(q)
            angles=q[i]
            ends=(angles+np.r_[angles[1:],angles[0]+2*np.pi])/2
            return x[i[np.argsort(ends%(2*np.pi))]],np.sort(ends%(2*np.pi))
        a,X=order(a);b,Y=order(b)
        F=[];i=0;j=0
        for k in np.argsort(np.r_[X,Y],kind='stable'):
            if k<len(a):
                F.append([a[i],a[(i+1)%len(a)],b[j]])
                i=(i+1)%len(a)
            else:
                F.append([a[i],b[(j+1)%len(b)],b[j]])
                j=(j+1)%len(b)
        parts.append(np.array(F))
    if cap[0]:parts.append(fill_ring(rings[0],False))
    if cap[1] and len(rings[-1])>2:parts.append(fill_ring(rings[-1]))
    return tris(parts)
def pieces(m,eps=1e-4):
    p,t=m
    return {g[0]:subset(p,t,g) for g in components(p,t,eps)}
def write_geo(g,path):
    path.parent.mkdir(parents=True,exist_ok=True)
    np.savez(path,p=g[0],t=g[1])
def boolean(ms,method='Add',tolerance=.00001):
    import manifold3d as man
    def to(m):
        y=man.Manifold(man.Mesh64(np.ascontiguousarray(m[0],np.float64),np.ascontiguousarray(m[1],np.uint64)))
        assert y.status()==man.Error.NoError
        return y
    x=man.Manifold.batch_boolean([to(m) for m in ms],getattr(man.OpType,method))
    a=x.simplify(tolerance).to_mesh64()
    assert x.status()==man.Error.NoError,x.status()
    return prepare(np.asarray(a.vert_properties)[:,:3],np.asarray(a.tri_verts).astype('i4'))
