"""Replace one FBX mesh in place in its original object hierarchy. Supports n-gon source arrays."""
from surface import *
from itertools import permutations,product
def axes_for(raw,post):
    assert raw.shape==post.shape
    for p in permutations(range(3)):
        for signs in product((1.,-1.),repeat=3):
            R=np.eye(3)[:,p]*signs
            if np.linalg.det(R)>0 and np.max(abs(raw@R-post))<=8e-5:return R
    raise ValueError('unknown vertex transform')

def rewrite(src,cached,dst,v,t,q,n=None):
    root,version=parse_fbx.parse(str(src));g=node(root,'Objects/Geometry')
    with np.load(cached) as original:
        rot=axes_for(field(g,'Vertices',3),original['p'])
        before=topology(original['p'],original['t'])
        prior=len(original['t'])
    v=v.astype('f8');t=t.astype('i4');q=q.astype('f8')
    assert len(np.unique(t))==len(v) and len(t)==len(q)
    tri=v[t]
    if n is None:n=flat(tri)
    assert np.isfinite(v).all() and np.isfinite(q).all()
    assert q.min()>=0 and q.max()<=1
    assert np.min(abs(area2(q.astype('f4').astype('f8'))))>=1e-12
    assert np.min(np.linalg.norm(np.cross(tri[:,1]-tri[:,0],tri[:,2]-tri[:,0]),axis=1))>2e-10
    assert np.min((n*flat(tri)).sum(2))>.001
    if any(c.id==b'LayerElementTangent' for c in g.elems):
        tx,ty=tangent_basis(tri,q,n)
        for h,values in [('Tangent',tx),('Binormal',ty)]:
            elem='LayerElement'+h
            assert val(g,elem+'/ReferenceInformationType')==b'Direct'
            replace(g,elem+'/'+h+'s',values@rot.T)
    assert val(g,'LayerElementNormal/ReferenceInformationType')==b'IndexToDirect'
    if any(c.id==b'LayerElementMaterial' for c in g.elems):
        assert val(g,'LayerElementMaterial/MappingInformationType')==b'AllSame'
    if any(c.id==b'LayerElementSmoothing' for c in g.elems):
        assert val(g,'LayerElementSmoothing/MappingInformationType')==b'ByPolygon'
        replace(g,'LayerElementSmoothing/Smoothing',np.zeros(len(t),'i4'))
    replace(g,'Vertices',v@rot.T)
    indices=t.copy();indices[:,2]=~indices[:,2]
    replace(g,'PolygonVertexIndex',indices)
    update_edges(g,t)
    indexed(g,'LayerElementUV/UV','LayerElementUV/UVIndex',q)
    mode=node(g,'LayerElementNormal/MappingInformationType')
    assert mode.props[0] in (b'ByPolygonVertex',b'ByVertice',b'ByVertex')
    mode.props[0]=b'ByPolygonVertex'
    indexed(g,'LayerElementNormal/Normals','LayerElementNormal/NormalsIndex',n@rot.T)
    assert np.array_equal(ids_array(g),t)
    assert np.allclose(map_uv(g),q) and np.allclose(normals(g)@rot,n)
    dst.parent.mkdir(parents=True,exist_ok=True)
    write(root,version,dst)
    return dict(before=prior,after=len(t),before_topology=before,after_topology=topology(v,t),before_sha=digest(src),after_sha=digest(dst),
                delta_bytes=dst.stat().st_size-src.stat().st_size)
