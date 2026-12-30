"""Preserve vertex identity, polygon order, UV, normals on unchanged faces and material bindings."""
from surface import *
from geo import desc,savej,Mesh
def relocate(a,p,dest):
    g=a.g;mask=np.any(a.p!=p,axis=1);changed=mask[a.t].any(1)
    assert np.isfinite(p).all() and changed.any()
    new=p[a.t[changed]];old=a.tri[changed]
    proj=np.sum(normal(new)*normal(old),-1)
    assert proj.min()>.15,(a.name,proj.min())
    assert np.linalg.norm(np.cross(new[:,1]-new[:,0],new[:,2]-new[:,0]),axis=1).min()>1.e-9
    p0=a.raw.copy();p0[mask]=p[mask]@a.inv;replace(g,'Vertices',p0)
    n=normals(g).copy()
    fix=(proj<1.-1.e-11)
    ids=np.flatnonzero(changed)[fix]
    assert not len(ids) or np.min(((n[ids]@a.R)*flat(old[fix])).sum(2))>.999
    if len(ids):
        nn=flat(new[fix]);n[ids]=nn@a.inv
        assert val(g,'LayerElementNormal/MappingInformationType')==b'ByPolygonVertex'
        if val(g,'LayerElementNormal/ReferenceInformationType')==b'IndexToDirect':
            ii=field(g,'LayerElementNormal/NormalsIndex',3);prior=field(g,'LayerElementNormal/Normals',3)
            add,ind=np.unique(n[ids].reshape(-1,3),axis=0,return_inverse=True)
            ii[ids]=ind.reshape(-1,3)+len(prior)
            replace(g,'LayerElementNormal/Normals',np.vstack([prior,add]))
            replace(g,'LayerElementNormal/NormalsIndex',ii)
        else:replace(g,'LayerElementNormal/Normals',n)
        tang=tangent_data(g)
        if tang:
            for (name,oldval),arr in zip(tang,tangent_basis(new[fix],a.q[ids],nn)):
                oldval[ids]=arr@a.inv;replace(g,name,oldval)
    assert np.array_equal(a.q,map_uv(g)) and np.array_equal(a.t,ids_array(g))
    result=dest/a.k/a.name;result.parent.mkdir(parents=True,exist_ok=True)
    assert not result.exists()
    write(a.root,a.version,result)
    return dict(original=digest(a.f),final=digest(result),before_bytes=a.f.stat().st_size,after_bytes=result.stat().st_size,points=int(mask.sum()),faces=int(changed.sum()),normal_frames=int(len(ids)),minimum_cosine=round(float(proj.min()),7),max_step=round(float(np.linalg.norm(p-a.p,axis=1).max()),7),topo_before=topology(a.p,a.t),topo_after=topology(p,a.t))
def through(tri,m,eps=.0001):
    # Cast each oriented triangle edge to its next vertex. Exclude endpoint contact.
    ray=np.roll(tri,-1,axis=1)-tri
    p=tri.reshape(-1,3);ray=ray.reshape(-1,3)
    L=np.linalg.norm(ray,axis=1);n=ray/L[:,None]
    i,d,b=m.cast(p+n*eps,n)
    hit=(i>=0)&(d<L-2*eps)
    return np.where(hit)[0],i[hit]
def pierce(tri,win):
    i,j=through(tri,win)
    u,v=through(win.tri,Mesh(tri.reshape(-1,3),np.arange(tri.size//3).reshape(-1,3)))
    return dict(body_edges=int(len(i)),window_edges=int(len(u)),window_faces_hit=int(len(np.unique(j))),body_faces_hit=int(len(np.unique(v))),coord_unique=int(len(np.unique(np.r_[u//3,j]))))
