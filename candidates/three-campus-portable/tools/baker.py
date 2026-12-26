"""Restore only the two source-supported roof forms in the historical far body."""
from pathlib import Path
import array, json, shutil, sys
import bpy
import numpy as np
from mathutils.bvhtree import BVHTree
from io_scene_fbx import parse_fbx, encode_bin
sys.path.insert(0, str(Path(__file__).resolve().parent))
from blender_check import checked_file, sha, visit, typed_tree_hash, encode_node

names=['BakerDining'+s+'.fbx' for s in ('','_LOD1','_LOD2')]
locked=['79b9cb288c1637d42d79a7bea852dbd594fdbf0c84a344a4848a747dd871e82f',
        '453c340210f6b6016252a1bacce38bc5760652f7af2c638dc72b3426e25fe795',
        '79ac808814ce4be73c6433022fb85fd2539c581ae6806200c17bd307b3610c7f']
def field(tree,key):
    n, = [a for a in visit(tree) if a.id==key.encode()]
    return n.props[0]
def arr(mesh,key,w):
    return np.asarray(field(mesh,key)).reshape(-1,w).copy()
def addition(mesh,key,data):
    orig=field(mesh,key)
    orig.extend(array.array(orig.typecode,np.asarray(data).ravel().tolist()))
def geom(tree):
    g, = [a for a in visit(tree) if a.id==b'Geometry']
    return g
def feature(src):
    verts=arr(src,'Vertices',3)
    hits=arr(src,'PolygonVertexIndex',3)
    assert (hits[:,:2]>=0).all() and (hits[:,2]<0).all()
    hits[:,2]=~hits[:,2]
    tri=verts[hits]
    where=np.nonzero(tri[:,:,2].max(axis=1)>6.7)[0]
    assert len(where)==20 and tri[where].min(1)[:,2].min()>5.7999
    return tri[where],where,hits[where]

def extend(src,dst):
    tri,sel,hits=feature(src)
    vertex_count=len(arr(dst,'Vertices',3))
    loop_count=len(field(dst,'PolygonVertexIndex'))
    loops=(sel[:,None]*3+np.arange(3)).flatten()
    ids,compact=np.unique(hits.flatten(),return_inverse=True)
    addition(dst,'Vertices',arr(src,'Vertices',3)[ids])
    polys=compact.reshape(-1,3)+vertex_count
    edges={}
    for i,t in enumerate(polys):
        for j,x in enumerate(t):
            edges.setdefault(tuple(sorted((x,t[(j+1)%3]))),loop_count+i*3+j)
    polys[:,2]=~polys[:,2]
    addition(dst,'PolygonVertexIndex',polys)
    addition(dst,'Edges',list(edges.values()))
    addition(dst,'Smoothing',arr(src,'Smoothing',1)[sel])
    for channel,index,w in [('UV','UVIndex',2),('Normals','NormalsIndex',3)]:
        src_id=arr(src,index,1).ravel()[loops]
        keys,idx=np.unique(src_id,return_inverse=True)
        addition(dst,index,idx+len(arr(dst,channel,w)))
        addition(dst,channel,arr(src,channel,w)[keys])
    for channel in ['Tangents','Binormals']:
        addition(dst,channel,arr(src,channel,3)[loops])
    assert len(ids)==16 and len(edges)==34
    assert np.array_equal(feature(dst)[0],tri)

def reopen(p):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.fbx(filepath=str(p),use_image_search=False)
    o, = [o for o in bpy.context.scene.objects if o.type=='MESH']
    m=o.data
    m.calc_loop_triangles()
    pts=[o.matrix_world@v.co for v in m.vertices]
    ids=[t.vertices[:] for t in m.loop_triangles]
    tree=BVHTree.FromPolygons(pts,ids,all_triangles=True)
    def samples(z):
        values=[]
        for x,y in [(-23,-5),(-16,4)]:
            for a in np.linspace(x-1.48,x+1.48,15):
                for b in np.linspace(y-1.98,y+1.98,20):
                    pos=tree.ray_cast((a,b,z),(0,0,-1),2)[0]
                    values.append(pos.z if pos else -1)
        return np.array(values)
    return (np.array(pts)[ids],np.array([q.uv[:] for q in m.uv_layers.active.data]).reshape(-1,3,2),
            np.array([n.vector[:] for n in m.corner_normals]).reshape(-1,3,3),samples(7.5),samples(6.0))

def main(src,dst):
    assert [sha(src/n) for n in names]==locked
    trees=[parse_fbx.parse(str(src/n)) for n in names]
    assert {v for t,v in trees}=={7400}
    a,m,z=[geom(t) for t,v in trees]
    assert np.array_equal(feature(a)[0],feature(m)[0])
    extend(m,z)
    tree,version=trees[-1]
    h=typed_tree_hash(tree)
    shutil.copytree(src,dst)
    target=dst/names[-1]
    with encode_bin.FBXElem.enable_multithreading_cm():
        out=encode_node(tree)
    encode_bin.write(str(target),out,version)
    new,v=parse_fbx.parse(str(target))
    assert v==version and typed_tree_hash(new)==h
    assert all(sha(q)==sha(src/q.name) for q in dst.iterdir() if q!=target)
    before=reopen(src/names[-1])
    after=reopen(target)
    mid=reopen(src/names[1])
    mask=mid[0][:,:,2].max(axis=1)>6.7
    for i in range(3):
        assert np.array_equal(before[i],after[i][:230]),i
        assert np.max(abs(mid[i][mask]-after[i][230:]))<1e-6,i
    assert (abs(before[3]-5.8)<1e-5).all()
    assert (abs(after[3]-6.8)<1e-5).all() and (abs(after[4]-5.8)<1e-5).all()
    assert (reopen(dst/'BakerDining_LOD2_Gra.fbx')[3]==-1).all()
    report=checked_file(target,{})
    assert report['tri']==250 and not any(report[k] for k in ['zero','collapsed_uv','missing_uv','outside_uv'])
    report.update(before_sha256=locked[2],before_bytes=(src/names[-1]).stat().st_size,after_bytes=target.stat().st_size,
                  body_triangles_before=230,unchanged_files=len(list(src.iterdir()))-1,
                  old_top_m=round(before[3].max(),5),new_top_m=round(after[3].max(),5),
                  sample_points_per_test=len(after[3]),grass_hits_in_footprints=0,unchanged_original_corners=690,
                  transferred_source_corners=60,scope='Model LOD continuity only. Courtyard and skylight survey pending.')
    (dst.parent/'baker-check.json').write_text(json.dumps(report,indent=2)+'\n')
    print(report)
if __name__=='__main__':
    main(*(Path(x).resolve() for x in sys.argv[sys.argv.index('--')+1:]))
