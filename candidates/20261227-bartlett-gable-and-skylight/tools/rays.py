"""Normal-directed surface correspondence in source metres. Misses always carry a flag."""
import numpy as np
from embreex.mesh_construction import TriangleMesh
from embreex.rtcore_scene import EmbreeScene
def unit(n):
    return n/np.maximum(np.linalg.norm(n,axis=-1,keepdims=True),1.e-15)
def vector(x):
    return np.cross(x[:,1]-x[:,0],x[:,2]-x[:,0])
def basis(tri,uv):
    n=unit(vector(tri))
    # numpy.linalg.solve is susceptible to precision loss on thin but valid UVs.
    a,b=(uv[:,1:].astype('f8')-uv[:,:1].astype('f8')).transpose(1,0,2)
    dp=tri[:,1:].astype('f8')-tri[:,:1].astype('f8')
    det=a[:,0]*b[:,1]-a[:,1]*b[:,0]
    v=unit(dp[:,0]*b[:,1:]-dp[:,1]*a[:,1:])
    x=v*np.sign(det[:,None])
    y=unit(np.cross(n,v))
    return np.stack([x,y,n],1)
def blend3(data,weights):
    return np.einsum('ij,ij...->i...',weights,data)
def bary(uv,point):
    a=uv[:,0];b=uv[:,1]-a;c=uv[:,2]-a;p=point-a
    def det(b,c):return b[:,0]*c[:,1]-b[:,1]*c[:,0]
    area=det(b,c)
    b1=det(p,c)/area;b2=det(b,p)/area
    return np.column_stack([1.-b1-b2,b1,b2])
class Mesh:
    def __init__(self,p,t,uv=None):
        self.p=p.astype('f8');self.t=t.astype('i4');self.uv=uv
        self.tri=self.p[self.t]
        normals=vector(self.tri)
        self.n=unit(normals);self.area=np.linalg.norm(normals,axis=1)*.5
        self.scene=EmbreeScene()
        self.geom=TriangleMesh(scene=self.scene,vertices=self.p.astype('f4'),indices=self.t)
    @classmethod
    def read(cls,f):
        with np.load(f) as d:return cls(d['p'],d['t'],d['uv'])
    def cast(self,o,d):
        a=self.scene.run(np.ascontiguousarray(o,dtype='f4'),np.ascontiguousarray(d,dtype='f4'),query='INTERSECT',output=1)
        i=a['primID'];s=np.where(i<0,np.inf,a['tfar']).astype('f8')
        w=np.column_stack([1.-a['u']-a['v'],a['u'],a['v']]).astype('f8')
        w[i<0]=0.
        return i,s,w
    def closest(self,p,n,cutoff=2.,angle=.85,eps=.00015):
        # Near-plane offset protects against exactly coincident samples.
        chosen=np.full(len(p),-1,dtype='i4')
        sign_d=np.full(len(p),np.inf)
        w=np.zeros((len(p),3))
        for sign in (1,-1):
            i,d,b=self.cast(p-eps*sign*n,n*sign)
            dot=np.sum(n*self.n[i],axis=1)
            dis=(d-eps)*sign
            hit=(i>=0)&(dot>angle)&(abs(dis)<cutoff)&(abs(dis)<abs(sign_d))
            chosen[hit]=i[hit];sign_d[hit]=dis[hit];w[hit]=b[hit]
        return chosen,sign_d,w
    def sample(self,face,w):
        return blend3(self.uv[face],w)
def points(mesh,weights):
    co=np.einsum('ij,kjl->kil',weights,mesh.tri).reshape(-1,3)
    norm=np.repeat(mesh.n,len(weights),0)
    area=np.repeat(mesh.area/len(weights),len(weights))
    return co,norm,area
def samples4():
    return np.array([[1/3]*3,[.76,.12,.12],[.12,.76,.12],[.12,.12,.76]],'f8')
