"""Orthogonal UV charts with a full per-loop basis on files that store it."""
import numpy as np
from fbx_helpers import node,corners,norm,normals,field,replace,set_uv,map_uv

def area2(q):
    s,t=(q[:,1:]-q[:,:1]).transpose(1,0,2)
    return s[:,0]*t[:,1]-s[:,1]*t[:,0]

def tangent_data(g):
    out=[]
    for k in ['Tangent','Binormal']:
        name='LayerElement'+k
        if not any(c.id==name.encode() for c in g.elems):
            assert not out
            return []
        path=name+'/'+k+'s'
        out.append((path,field(g,path,3).reshape(-1,3,3)))
    return out

def basis(g,mask,uv):
    p=corners(g)[mask].astype('f8')
    n=norm(normals(g)[mask].astype('f8'))
    dp=p[:,1:]-p[:,:1]
    duv=uv[:,1:]-uv[:,:1]
    jac=np.linalg.solve(duv,dp)
    t=jac[:,0:1]
    t=norm(t-(n*t).sum(2,keepdims=True)*n)
    b=norm(np.cross(n,t))
    sign=np.sign((b*jac[:,1:2]).sum(2,keepdims=True))
    b*=sign
    assert np.all(abs(sign)==1)
    return t,b

def make_chart(g,mask):
    # Use a cyclic permutation of corners to keep a stable edge as the U axis.
    # Where available, prefer the edge closest to the original tangent direction.
    p=corners(g)[mask].astype('f8')
    n=norm(normals(g)[mask].astype('f8'))
    edges=np.roll(p,-1,axis=1)-p
    lengths=np.linalg.norm(edges,axis=2)
    axes=norm(edges)
    score=lengths/lengths.max(1,keepdims=True)
    original=tangent_data(g)
    orientation=np.sign(area2(map_uv(g)[mask]))
    orientation[orientation==0]=-1
    mirror=np.ones(len(p))
    if original:
        ref=original[0][1][mask].mean(1)
        alignment=np.einsum('nid,nd->ni',axes,ref)
        score=0.02*score+abs(alignment)
        ix=score.argmax(1)
        mirror=np.where(alignment[np.arange(len(p)),ix]<0,-1,1)
    else: ix=score.argmax(1)
    unit=np.array([[-1.,-1.],[1.,-1.],[-1.,1.]])
    chart=unit[(np.arange(3)-ix[:,None])%3]
    chart[:,:,0]*=mirror[:,None]
    chart[:,:,1]*=(orientation*mirror)[:,None]
    return chart

def assign(g,mask,new):
    # Do not add basis layers to FBXs which delegate tangent generation to the importer.
    original=tangent_data(g)
    assert len(new)==mask.sum() and np.min(new)>0 and np.max(new)<1
    assert np.array_equal(new,new.astype('f2').astype('f8'))
    assert (abs(area2(new))>2e-9).all()
    if original:
        for (key,a),fixed in zip(original,basis(g,mask,new)):
            a[mask]=fixed
            replace(g,key,a)
    old=map_uv(g)
    set_uv(g,mask,new)
    assert np.array_equal(map_uv(g)[mask],new)
    assert np.array_equal(map_uv(g)[~mask],old[~mask])
    result=dict(loops=int(mask.sum()*3),min_area=float(abs(area2(new)).min()/2),has_explicit_basis=bool(original))
    if original:
        t,b=[a[mask].astype('f8') for key,a in tangent_data(g)]
        n=norm(normals(g)[mask].astype('f8'))
        gram=np.stack([n,t,b],2)
        err=abs(gram@gram.swapaxes(-2,-1)-np.eye(3)).max()
        assert err<1e-5
        result['max_basis_error']=float(err)
    return result
