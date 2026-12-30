"""Measured sections, connected triangles and far atlas. Lengths in local metres."""
from mid_surface import *
from antialias import Filtered
from geo import asset,savej,desc,bounds
from surface import normal,flat
from support_scan import tags
from panelatlas import Tiles
from types import SimpleNamespace
from collections import OrderedDict
from planar_screen import check
import shapely as sh
def soup(t):return Mesh(t.reshape(-1,3),np.arange(t.size//3).reshape(-1,3))
def planar(xy,lev,axis=2,sign=1):
    s=np.asarray(xy,'f8').reshape(-1,3,2)
    t=np.roll(np.dstack((s,np.full((len(s),3),lev))),axis-2,axis=2)
    neg=normal(t)[:,axis]*sign<0
    t[neg]=t[neg,::-1]
    return t
def solid(poly,low,high,axis=2):
    # The positive orientation of the section follows the two remaining axes cyclically.
    p=sh.orient_polygons(sh.Polygon(poly));assert p.is_valid and not p.is_empty and not len(p.interiors)
    q=sh.get_coordinates(p)[:-1]
    xy=[sh.get_coordinates(t)[:3]for t in sh.get_parts(sh.constrained_delaunay_triangles(p))]
    result=[planar(xy,low,axis,-1),planar(xy,high,axis,1)]
    a=np.c_[q,np.full(len(q),low)];b=np.c_[q,np.full(len(q),high)]
    sides=[]
    for i in range(len(q)):
        j=(i+1)%len(q)
        sides.extend([[a[i],a[j],b[j]],[b[j],b[i],a[i]]])
    result.append(np.roll(np.array(sides),axis-2,axis=2))
    t=np.concatenate(result)
    assert not any(topology(t.reshape(-1,3),np.arange(3*len(t)).reshape(-1,3)).values())
    return t
def box(lo,hi):
    x,y,z=lo;X,Y,Z=hi
    return solid([[x,y],[X,y],[X,Y],[x,Y]],z,Z)
def oriented(t,c):
    u=np.asarray(t).copy()
    rev=(normal(u)*(u.mean(1)-c)).sum(1)<0
    u[rev]=u[rev,::-1]
    return u
def frame3(sections):
    a,b,c=np.asarray(sections)
    t=[]
    for i,(l,h)in enumerate([(a,b),(b,c)]):
        pts=[l if i==0 else h]
        for g in range(3):
            j=(g+1)%3;pts.extend([[l[g],l[j],h[j]],[h[j],h[g],l[g]]])
        t.append(oriented(pts,(l+h).mean(0)*.5))
    t=np.vstack(t)
    assert not any(topology(t.reshape(-1,3),np.arange(3*len(t)).reshape(-1,3)).values())
    return t
def store(out,k,layers):
    triangles=[];names=[];vertices=[];indices=[];offset=0
    for name,src in layers.items():
        s=np.asarray(src).reshape(-1,3,3);assert len(s)
        p,t=np.unique(s.reshape(-1,3),axis=0,return_inverse=True)
        t=t.reshape(-1,3)
        assert np.min(np.linalg.norm(vector(s),axis=-1))>1e-9
        vertices.append(p);indices.append(t+offset);offset+=len(p)
        triangles.append(s);names.extend([name]*len(s))
    tri=np.vstack(triangles);n=len(tri)
    assert n<=500,n
    path=out/'geo'/(k+'.npz');path.parent.mkdir(parents=True,exist_ok=True)
    np.savez(path,p=np.vstack(vertices),t=np.vstack(indices),names=np.array(names))
    print(k,{g:len(x)for g,x in layers.items()},n,flush=True)
    return tri
class Bake(Filtered,Transfer):
    def customatlas(self):
        body=SimpleNamespace(m={k:(k,self.body.tri[self.names==k]) for k in dict.fromkeys(self.names)})
        tiles=Tiles([body],self.s,self.pad,4,lambda c:self.density.get(c.key,1.))
        return tiles.q,tiles.stat
    def passes(self):
        for k,v in self.reach.items():yield self.part==k,*v
    def project(self):
        for mask,out,depth,angle in self.passes():
            self.trace(mask,self.pos[mask],self.normal[mask],out,depth,angle,2)
        super().project()
    def apply(self,grid=4):
        self.grid=grid
        self.unwrap();self.project();self.export();self.report()
