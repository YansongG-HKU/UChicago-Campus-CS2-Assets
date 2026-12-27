"""Preserve FBX object settings and untargeted loops when replacing a bounded set of faces."""
from pathlib import Path
import numpy as np
from fbx_helpers import *
from chart import area2,tangent_data
from components import topology,components,weld

def normal(t):
    return norm(np.cross(t[:,1]-t[:,0],t[:,2]-t[:,0]))
def flat(t):
    return np.repeat(normal(t)[:,None,:],3,axis=1)
def tangent_basis(t,q,n):
    jac=np.linalg.solve(q[:,1:]-q[:,:1],t[:,1:]-t[:,:1])
    x=jac[:,:1]
    n=norm(n)
    projected=x-(x*n).sum(-1,keepdims=True)*n
    tx=norm(projected)
    ty=norm(np.cross(n,tx))
    h=np.sign((ty*jac[:,1:2]).sum(-1,keepdims=True))
    assert np.min(abs(h))==1
    return tx,ty*h
def ids_array(g):
    t=field(g,'PolygonVertexIndex',3)
    assert (t[:,:2]>=0).all() and (t[:,2]<0).all()
    t[:,2]=~t[:,2]
    return t

def indexed(g,name,ids,data):
    x,ind=np.unique(data.reshape(-1,data.shape[2]),axis=0,return_inverse=True)
    replace(g,name,x)
    replace(g,ids,ind.ravel())
def update_edges(g,t):
    a,b=t.ravel(),np.roll(t,-1,axis=1).ravel()
    _,e=np.unique(np.stack([np.minimum(a,b),np.maximum(a,b)],1),axis=0,return_index=True)
    replace(g,'Edges',np.sort(e))
def record(result):return {k:int(v) for k,v in result.items()}

class Asset:
    def __init__(self,src,cache,k,base,level,layer='',axis=None):
        self.k=k
        self.base=base
        self.level=level
        self.stem=base+['','_LOD1','_LOD2'][level]
        self.name=self.stem+layer+'.fbx'
        self.f=src/k/self.name
        self.root,self.version=parse_fbx.parse(str(self.f))
        self.g=g=node(self.root,'Objects/Geometry')
        data=np.load(cache/k/(self.name+'.npz'))
        self.t=ids_array(g)
        self.raw=field(g,'Vertices',3)
        assert np.array_equal(self.t,data['t']),(self.name,'topology')
        if axis is None:
            mat=np.linalg.lstsq(np.column_stack([self.raw,np.ones(len(self.raw))]),data['p'],rcond=None)[0][:3]
            self.R=mat.round(4)
        else:self.R=np.asarray(axis,dtype='f8')
        self.inv=np.linalg.inv(self.R)
        assert np.linalg.det(self.R)>0 and np.allclose(self.R@self.R.T,np.eye(3)),(self.name,self.R)
        self.p=self.raw@self.R
        assert np.max(abs(self.p-data['p']))<6e-5,(self.name,self.R,np.max(abs(self.p-data['p'])))
        self.tri=self.p[self.t]
        self.q=map_uv(g)
        self.n=normals(g)@self.R
        self.groups={}
        for group in components(self.p,self.t,1e-4):self.groups[group[0].item()]=group

    def group(self,*items):
        return np.sort(np.concatenate([self.groups[i] for i in items]))
    def write(self,out,removed,xyz,uv,n=None,sections=None,eps=1e-6):
        g=self.g
        new=np.asarray(xyz,dtype='f8').reshape(-1,3,3)
        uv=np.asarray(uv,dtype='f8').reshape(-1,3,2)
        assert len(new)==len(uv)
        cut=np.zeros(len(self.t),bool)
        cut[np.asarray(removed,dtype=int)]=True
        kept=~cut
        if n is None:n=flat(new)
        else:n=np.asarray(n,dtype='f8').reshape(-1,3,3)
        assert n.shape==new.shape
        if len(new):
            area=np.linalg.norm(np.cross(new[:,1]-new[:,0],new[:,2]-new[:,0]),axis=1)/2
            assert area.min()>1e-10,(self.name,area.min())
            assert uv.min()>=-1e-5 and uv.max()<=1.00001 and (abs(area2(uv.astype('f4').astype('f8')))>=1e-12).all()
            assert np.isfinite(n).all()
        # Keep old vertex identity across the untouched triangles. Only newly created surfaces
        # share points by coordinate, with distinct groups for closed parts touching at an edge.
        old_i,old_tris=np.unique(self.t[kept],return_inverse=True)
        old_tris=old_tris.reshape(-1,3)
        sections=np.zeros(len(new),int) if sections is None else np.asarray(sections,int)
        assert len(sections)==len(new)
        key=np.column_stack([np.repeat(sections,3),np.rint(new.reshape(-1,3)/eps).astype('i8')])
        _,pidx,tri=np.unique(key,axis=0,return_index=True,return_inverse=True)
        add=new.reshape(-1,3)[pidx]@self.inv
        p=np.vstack([self.raw[old_i],add])
        t=np.vstack([old_tris,len(old_i)+tri.reshape(-1,3)])
        assert (np.diff(np.sort(t,axis=1),axis=1)>0).all(),self.name
        points=p[t]@self.R
        assert np.array_equal(points[:kept.sum()],self.tri[kept])
        if len(new):
            assert np.max(abs(points[kept.sum():]-new))<=eps*1.001
            new=points[kept.sum():]
        info=dict(before=len(self.t),after=len(t),removed=int(cut.sum()),added=len(new),
                  before_topology=topology(self.p,self.t,1e-5),after_topology=topology(p@self.R,t,1e-5))
        tang=tangent_data(g)
        if tang:
            if len(new):bases=tangent_basis(new,uv,n)
            else:bases=(np.zeros((0,3,3)),)*2
            for (name,arr),b in zip(tang,bases):
                replace(g,name,np.concatenate([arr[kept],b@self.inv]))
        if any(c.id==b'LayerElementSmoothing' for c in g.elems):
            layer=node(g,'LayerElementSmoothing')
            assert val(layer,'MappingInformationType')==b'ByPolygon'
            s=field(layer,'Smoothing',1).ravel()
            replace(layer,'Smoothing',np.r_[s[kept],np.zeros(len(new),'i4')])
        if any(c.id==b'LayerElementMaterial' for c in g.elems):
            assert val(g,'LayerElementMaterial/MappingInformationType')==b'AllSame'
        replace(g,'Vertices',p)
        idx=t.copy();idx[:,2]=~idx[:,2]
        replace(g,'PolygonVertexIndex',idx)
        update_edges(g,t)
        indexed(g,'LayerElementUV/UV','LayerElementUV/UVIndex',np.concatenate([self.q[kept],uv]))
        indexed(g,'LayerElementNormal/Normals','LayerElementNormal/NormalsIndex',
                np.concatenate([self.n[kept]@self.inv,n@self.inv]))
        assert np.array_equal(map_uv(g)[:kept.sum()],self.q[kept])
        assert np.allclose(normals(g)[:kept.sum()]@self.R,self.n[kept],atol=1e-8)
        assert np.array_equal(ids_array(g),t)
        b=out/self.k/self.name
        b.parent.mkdir(parents=True,exist_ok=True)
        write(self.root,self.version,b)
        info.update(before_sha=digest(self.f),after_sha=digest(b),delta_bytes=b.stat().st_size-self.f.stat().st_size)
        return info
