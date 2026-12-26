"""Read and serialize Blender FBX binary arrays with strong round-trip checks."""
import array,hashlib,sys,types,zlib
from pathlib import Path
import numpy as np
if 'io_scene_fbx' not in sys.modules:
    addon=types.ModuleType('io_scene_fbx')
    addon.__path__=['/usr/share/blender/scripts/addons_core/io_scene_fbx']
    sys.modules[addon.__name__]=addon
from io_scene_fbx import parse_fbx,encode_bin
METHODS=dict(zip(b'BCZYILFDRSifdlbc',('add_bool','add_char','add_int8','add_int16','add_int32','add_int64','add_float32','add_float64','add_bytes','add_string','add_int32_array','add_float32_array','add_float64_array','add_int64_array','add_bool_array','add_byte_array')))
def node(n,path):
    for field in path.split('/'):
        n,=[item for item in n.elems if item.id==field.encode()]
    return n
def val(n,path):
    return node(n,path).props[0]
def field(n,path,w):
    return np.array(val(n,path)).reshape(-1,w)
def replace(n,path,data):
    at=node(n,path)
    a=at.props[0]
    at.props[0]=array.array(a.typecode,np.asarray(data,dtype=np.asarray(a).dtype).ravel().tobytes())
def clone(n):
    z=encode_bin.FBXElem(n.id)
    for k,v in zip(n.props_type,n.props):
        getattr(z,METHODS[k])(v)
    z.elems=list(map(clone,n.elems))
    return z
def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()
def same(a,b):
    assert a.id==b.id and a.props_type==b.props_type and len(a.elems)==len(b.elems) and len(a.props)==len(b.props),a.id
    for v,w in zip(a.props,b.props):
        if isinstance(v,array.array):
            assert v.typecode==w.typecode and v.tobytes()==w.tobytes(),a.id
        else: assert v==w,(a.id,v,w)
    for u,v in zip(a.elems,b.elems):same(u,v)
def write(tree,version,target,level=9):
    lib=encode_bin.zlib
    encode_bin.zlib=types.SimpleNamespace(compress=lambda data,unused=1:zlib.compress(data,level))
    try:
        with encode_bin.FBXElem.enable_multithreading_cm():fb=clone(tree)
        encode_bin.write(str(target),fb,version)
    finally:
        encode_bin.zlib=lib
    check,v=parse_fbx.parse(str(target))
    assert v==version
    same(tree,check)
def norm(v):
    l=np.linalg.norm(v,axis=-1,keepdims=True)
    if l.min()<1e-12:raise ValueError('Undefined direction')
    return v/l
def corners(g):
    tri=field(g,'PolygonVertexIndex',3)
    assert (tri[:,:2]>=0).all() and (tri[:,2]<0).all()
    tri[:,2]=~tri[:,2]
    return field(g,'Vertices',3)[tri]
def map_uv(g):
    layer=node(g,'LayerElementUV')
    assert val(layer,'MappingInformationType')==b'ByPolygonVertex' and val(layer,'ReferenceInformationType')==b'IndexToDirect'
    return field(layer,'UV',2)[field(layer,'UVIndex',3)]
def set_uv(g,sel,uv):
    layer=node(g,'LayerElementUV')
    pool=field(layer,'UV',2)
    ids=field(layer,'UVIndex',3)
    add,inv=np.unique(uv.reshape(-1,2),axis=0,return_inverse=True)
    ids[sel]=len(pool)+inv.reshape(-1,3)
    replace(layer,'UV',np.concatenate([pool,add]))
    replace(layer,'UVIndex',ids)
def normals(g):
    n=node(g,'LayerElementNormal')
    if val(n,'ReferenceInformationType')==b'IndexToDirect':
        return field(n,'Normals',3)[field(n,'NormalsIndex',3)]
    return field(n,'Normals',3).reshape(-1,3,3)
