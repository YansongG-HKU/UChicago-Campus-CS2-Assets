"""Bind a rebaked atlas onto the original raw mesh, preserving all FBX vertex values and face order."""
from geo import *
from surface import field,map_uv,indexed,ids_array,tangent_basis,parse_fbx,node,val,replace,write,digest
from scipy.spatial import cKDTree
def bind(d,k,source,out):
    a=asset(d,k,2)
    m=readmesh(d,k,2)
    base=source/'edits'/k/a.name
    root,version=parse_fbx.parse(str(base))
    g=node(root,'Objects/Geometry')
    with np.load(source/'geo'/(k+'.npz'))as f:chart=f['p'][f['t']]
    q=map_uv(g)
    assert len(chart)==len(m.t)==len(q)
    assert np.max(abs(field(g,'Vertices',3)[ids_array(g)]@a.R-chart))<.00005
    i,permutation=cKDTree(chart.reshape(-1,9)).query(m.tri.reshape(-1,9))
    assert i.max()<1.e-10 and len(set(permutation))==len(permutation)
    uv=q[permutation]
    assert np.min((a.n*flat(a.tri)).sum(2))>.99998
    indexed(a.g,'LayerElementUV/UV','LayerElementUV/UVIndex',uv)
    if any(c.id==b'LayerElementTangent' for c in a.g.elems):
        tx,ty=tangent_basis(a.tri,uv,a.n)
        for name,data in [('Tangent',tx),('Binormal',ty)]:
            prefix='LayerElement'+name
            assert val(a.g,prefix+'/ReferenceInformationType')==b'Direct'
            replace(a.g,prefix+'/'+name+'s',data@a.inv)
    assert np.array_equal(map_uv(a.g),uv)
    path=out/'edits'/k/a.name
    path.parent.mkdir(parents=True,exist_ok=True)
    assert not path.exists()
    write(a.root,a.version,path)
    check=node(parse_fbx.parse(str(path))[0],'Objects/Geometry')
    assert np.array_equal(field(check,'Vertices',3),a.raw)
    assert np.array_equal(ids_array(check),a.t)
    savej(out/'records'/k/'map.json',dict(base=digest(a.f),baked=digest(base),bound=digest(path),triangles=len(m.t),
          point_max_change=0.,chart_by_face=permutation.tolist()))
    print(k,len(permutation),path.stat().st_size,flush=True)
if __name__=='__main__':
 for k in j('sv2/subset.json'):bind(P(sys.argv[1]),k,P(sys.argv[2]),P(sys.argv[3]))
