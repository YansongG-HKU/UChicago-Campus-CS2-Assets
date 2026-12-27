"""Move only explicit vertices in the original FBX axes. Preserve loop UV, untouched normals, object and file settings."""
from replace_mesh import *
from review import j,save
from rays import Mesh
def fbx(root,k,l,s=''):
    stem=j(root/'index.json')[k]['base']
    name=stem+['','_LOD1','_LOD2'][l]+s+'.fbx'
    f=root/'staged'/k/name
    return f,Mesh.read(root/'cache'/k/(name+'.npz'))
def shift(original,m,dest,p,rigid=False):
    assert np.shape(p)==np.shape(m.p)
    tree,v=parse_fbx.parse(str(original));g=node(tree,'Objects/Geometry')
    raw=field(g,'Vertices',3)
    R=axes_for(raw,m.p)
    t=ids_array(g);assert np.array_equal(t,m.t)
    q=map_uv(g);assert np.max(abs(q-m.uv))<.00001
    dp=p-m.p;V=raw+dp@R.T
    moved=np.where(np.max(abs(dp),axis=1)>1.e-7)[0];assert len(moved)
    before=raw[t];after=V[t];affected=(abs(dp[t])>1.e-7).any((1,2))
    n0,n1=normal(before),normal(after);dots=(n0*n1).sum(1)
    affected&=np.linalg.norm(n0-n1,axis=1)>5.e-6
    assert np.min(dots)>.68,(original.name,np.min(dots))
    replace(g,'Vertices',V)
    if affected.any():
        n=normals(g)
        assert val(g,'LayerElementNormal/MappingInformationType')==b'ByPolygonVertex'
        assert val(g,'LayerElementNormal/ReferenceInformationType')==b'IndexToDirect'
        nv=flat(after[affected])
        idx=field(g,'LayerElementNormal/NormalsIndex',3);pool=field(g,'LayerElementNormal/Normals',3)
        extra,inv=np.unique(nv.reshape(-1,3),axis=0,return_inverse=True)
        idx[affected]=len(pool)+inv.reshape(-1,3)
        replace(g,'LayerElementNormal/Normals',np.vstack([pool,extra]))
        replace(g,'LayerElementNormal/NormalsIndex',idx)
        assert np.array_equal(n[~affected],normals(g)[~affected])
    if rigid:
        assert not affected.any()
        assert np.max(np.ptp(dp[t],axis=1))<2.e-12
    elif any(c.id==b'LayerElementTangent' for c in g.elems):
        # Derivatives may vary even on a parallel face for non-axis-aligned charts.
        take=(abs(dp[t])>1.e-7).any((1,2))
        tangent,binormal=tangent_basis(after[take],q[take],normals(g)[take])
        for kind,val3 in [('Tangent',tangent),('Binormal',binormal)]:
            key='LayerElement'+kind
            assert val(g,key+'/ReferenceInformationType')==b'Direct'
            k=key+'/'+kind+'s'
            a=field(g,k,3).reshape(-1,3,3)
            a[take]=val3
            replace(g,k,a)
    assert np.array_equal(map_uv(g),q)
    dest.parent.mkdir(parents=True,exist_ok=True);write(tree,v,dest)
    return dict(before=digest(original),after=digest(dest),moved_vertices=len(moved),
        largest_displacement_m=round(float(np.linalg.norm(dp,axis=1).max()),7),
        normals_updated=int(affected.sum()),triangles=len(t),byte_change=dest.stat().st_size-original.stat().st_size)
